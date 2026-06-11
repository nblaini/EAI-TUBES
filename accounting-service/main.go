package main

import (
	"database/sql"
	"encoding/csv"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

var (
	db      *sql.DB
	csvPath string
)

func initDB() {
	sqlitePath := os.Getenv("SQLITE_PATH")
	if sqlitePath == "" {
		sqlitePath = "/data/accounting.db"
	}
	csvPath = os.Getenv("CSV_PATH")
	if csvPath == "" {
		csvPath = "/data/journal.csv"
	}

	var err error
	db, err = sql.Open("sqlite3", sqlitePath)
	if err != nil {
		log.Fatal("[Accounting] Failed to open SQLite:", err)
	}

	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS journal_entries (
		id               INTEGER PRIMARY KEY AUTOINCREMENT,
		transaction_id   TEXT NOT NULL,
		event_type       TEXT NOT NULL,
		product_id       TEXT,
		qty              INTEGER,
		price            REAL,
		subtotal         REAL,
		total_amount     REAL,
		recorded_at      TEXT
	)`)
	if err != nil {
		log.Fatal("[Accounting] Failed to create table:", err)
	}

	if _, err := os.Stat(csvPath); os.IsNotExist(err) {
		f, _ := os.Create(csvPath)
		w := csv.NewWriter(f)
		w.Write([]string{"transaction_id", "event_type", "product_id", "qty", "price", "subtotal", "total_amount", "created_at"})
		w.Flush()
		f.Close()
	}

	log.Println("[Accounting] Database initialized")
}

// corsMiddleware adds CORS headers to all responses
func corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}
		next(w, r)
	}
}

// POST /journal — receives CSV from integration layer
func journalHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Failed to read body", http.StatusBadRequest)
		return
	}
	defer r.Body.Close()

	reader := csv.NewReader(strings.NewReader(string(body)))
	records, err := reader.ReadAll()
	if err != nil || len(records) < 2 {
		http.Error(w, "Invalid CSV", http.StatusBadRequest)
		return
	}

	recordedAt := time.Now().UTC().Format(time.RFC3339)
	tx, _ := db.Begin()

	for _, row := range records[1:] {
		if len(row) < 8 {
			continue
		}
		_, err := tx.Exec(`
			INSERT INTO journal_entries
				(transaction_id, event_type, product_id, qty, price, subtotal, total_amount, recorded_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			row[0], row[1], row[2], row[3], row[4], row[5], row[6], recordedAt,
		)
		if err != nil {
			log.Println("[Accounting] DB insert error:", err)
			tx.Rollback()
			http.Error(w, "DB error", http.StatusInternalServerError)
			return
		}

		f, _ := os.OpenFile(csvPath, os.O_APPEND|os.O_WRONLY, 0644)
		writer := csv.NewWriter(f)
		writer.Write(append(row[:8], recordedAt))
		writer.Flush()
		f.Close()
	}

	tx.Commit()
	log.Printf("[Accounting] Recorded %d journal entries", len(records)-1)
	fmt.Fprintf(w, `{"status":"ok","entries":%d}`, len(records)-1)
}

// GET /journal/list — list all entries
func listHandler(w http.ResponseWriter, r *http.Request) {
	rows, err := db.Query(
		"SELECT transaction_id, event_type, product_id, subtotal, total_amount, recorded_at FROM journal_entries ORDER BY id DESC LIMIT 50",
	)
	if err != nil {
		http.Error(w, "DB error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, "[")
	first := true
	for rows.Next() {
		var txID, evType, prodID, recAt string
		var subtotal, total float64
		rows.Scan(&txID, &evType, &prodID, &subtotal, &total, &recAt)
		if !first {
			fmt.Fprint(w, ",")
		}
		fmt.Fprintf(w, `{"transaction_id":"%s","event_type":"%s","product_id":"%s","subtotal":%v,"total_amount":%v,"recorded_at":"%s"}`,
			txID, evType, prodID, subtotal, total, recAt)
		first = false
	}
	fmt.Fprint(w, "]")
}

func healthHandler(w http.ResponseWriter, _ *http.Request) {
	fmt.Fprint(w, `{"status":"ok","service":"accounting-service"}`)
}

func main() {
	initDB()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}

	http.HandleFunc("/journal", corsMiddleware(journalHandler))
	http.HandleFunc("/journal/list", corsMiddleware(listHandler))
	http.HandleFunc("/health", corsMiddleware(healthHandler))

	log.Printf("[Accounting] Service running on port %s", port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}
