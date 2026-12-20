// Package pwakit embeds install guidance and per-device Web Push preferences.
package pwakit

import (
	"context"
	"crypto/ecdh"
	"database/sql"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	push "github.com/SherClockHolmes/webpush-go"
	_ "modernc.org/sqlite"
)

//go:embed assets
var assets embed.FS

type Topic struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description"`
}
type Config struct {
	Install                        *Install
	Name                           string
	Topics                         []Topic
	Contact, PublicKey, PrivateKey string
	// UserID must return a stable account ID from the app session or "" to deny.
	// Leave nil for anonymous broadcasts only.
	UserID func(*http.Request) string
}
type Kit struct {
	http.Handler
	db      *sql.DB
	config  Config
	allowed map[string]bool
	client  push.HTTPClient
}

var idPattern = regexp.MustCompile("^[a-z0-9][a-z0-9_-]{0,63}$")

// Open uses a dedicated SQLite file per application.
func Open(path string, c Config) (*Kit, error) {
	raw, err := base64.RawURLEncoding.DecodeString(c.PrivateKey)
	if err != nil {
		return nil, err
	}
	priv, err := ecdh.P256().NewPrivateKey(raw)
	if err != nil || base64.RawURLEncoding.EncodeToString(priv.PublicKey().Bytes()) != c.PublicKey {
		return nil, errors.New("invalid VAPID key pair")
	}
	if c.Contact == "" || c.Name == "" || len(c.Topics) == 0 {
		return nil, errors.New("name, contact and topics required")
	}
	mux := http.NewServeMux()
	k := &Kit{Handler: mux, config: c, allowed: map[string]bool{}, client: &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	for _, t := range c.Topics {
		if !idPattern.MatchString(t.ID) || t.Label == "" || k.allowed[t.ID] {
			return nil, fmt.Errorf("invalid or duplicate topic %q", t.ID)
		}
		k.allowed[t.ID] = true
	}
	if c.Install != nil {
		if err := c.Install.register(mux, c.Name); err != nil {
			return nil, err
		}
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY, auth TEXT, key TEXT, owner TEXT, topics TEXT)`)
	if err != nil {
		db.Close()
		return nil, err
	}
	k.db = db
	mux.Handle("GET /pwa/assets/{file}", http.StripPrefix("/pwa", http.FileServerFS(assets)))
	mux.HandleFunc("GET /pwa/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]any{"name": c.Name, "publicKey": c.PublicKey, "topics": c.Topics})
	})
	mux.HandleFunc("POST /pwa/device", k.device)
	return k, nil
}
func (k *Kit) Close() error { return k.db.Close() }

func valid(s push.Subscription) bool {
	u, err := url.Parse(s.Endpoint)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Fragment != "" || u.Path == "" {
		return false
	}
	switch u.Host {
	case "fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com":
	default:
		return false
	}
	auth, err := base64.RawURLEncoding.DecodeString(s.Keys.Auth)
	if err != nil || len(auth) != 16 {
		return false
	}
	p, err := base64.RawURLEncoding.DecodeString(s.Keys.P256dh)
	if err != nil {
		return false
	}
	_, err = ecdh.P256().NewPublicKey(p)
	return err == nil
}

func (k *Kit) device(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Header.Get("X-PWA-Kit") != "1" || r.Header.Get("Content-Type") != "application/json" {
		http.Error(w, "same-origin JSON required", 403)
		return
	}
	owner := ""
	if k.config.UserID != nil {
		owner = k.config.UserID(r)
		if owner == "" {
			http.Error(w, "sign in required", 401)
			return
		}
	}
	var req struct {
		Subscription push.Subscription
		Topics       *[]string
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&req) != nil || !valid(req.Subscription) {
		http.Error(w, "invalid or unsupported subscription", 400)
		return
	}
	s := req.Subscription
	ctx := r.Context()
	data := "[]"
	var err error
	if req.Topics == nil {
		err = k.db.QueryRowContext(ctx, "SELECT topics FROM devices WHERE endpoint=? AND auth=? AND key=? AND owner=?", s.Endpoint, s.Keys.Auth, s.Keys.P256dh, owner).Scan(&data)
		if errors.Is(err, sql.ErrNoRows) {
			err = nil
		}
	} else {
		seen := map[string]bool{}
		for _, id := range *req.Topics {
			if !k.allowed[id] || seen[id] {
				http.Error(w, "invalid topic", 400)
				return
			}
			seen[id] = true
		}
		if len(seen) == 0 {
			_, err = k.db.ExecContext(ctx, "DELETE FROM devices WHERE endpoint=? AND auth=? AND key=?", s.Endpoint, s.Keys.Auth, s.Keys.P256dh)
		} else {
			b, _ := json.Marshal(*req.Topics)
			data = string(b)
			res, e := k.db.ExecContext(ctx, `INSERT INTO devices VALUES(?,?,?,?,?) ON CONFLICT(endpoint)
DO UPDATE SET owner=excluded.owner,topics=excluded.topics WHERE auth=excluded.auth AND key=excluded.key`, s.Endpoint, s.Keys.Auth, s.Keys.P256dh, owner, data)
			err = e
			if err == nil {
				if n, _ := res.RowsAffected(); n == 0 {
					http.Error(w, "subscription conflict", 409)
					return
				}
			}
		}
	}
	if err != nil {
		http.Error(w, "storage unavailable", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, data)
}

type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
}
type Result struct{ Accepted, Expired, Failed int }

func (k *Kit) Broadcast(ctx context.Context, topic string, m Message) (Result, error) {
	return k.send(ctx, nil, topic, m)
}
func (k *Kit) SendTo(ctx context.Context, user, topic string, m Message) (Result, error) {
	if user == "" {
		return Result{}, errors.New("user required")
	}
	return k.send(ctx, &user, topic, m)
}
func (k *Kit) send(ctx context.Context, user *string, topic string, m Message) (Result, error) {
	var result Result
	payload, _ := json.Marshal(m)
	if !k.allowed[topic] || m.Title == "" || len(payload) > 3500 || m.URL != "" && (!strings.HasPrefix(m.URL, "/") || strings.HasPrefix(m.URL, "//") || strings.Contains(m.URL, "\\")) {
		return result, errors.New("invalid topic, message or local URL")
	}
	rows, err := k.db.QueryContext(ctx, `SELECT endpoint,auth,key FROM devices WHERE (? IS NULL OR owner=?) AND EXISTS(SELECT 1 FROM json_each(topics) WHERE value=?)`, user, user, topic)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	var devices []push.Subscription
	for rows.Next() {
		var s push.Subscription
		if err := rows.Scan(&s.Endpoint, &s.Keys.Auth, &s.Keys.P256dh); err != nil {
			return result, err
		}
		devices = append(devices, s)
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	for _, s := range devices {
		if ctx.Err() != nil {
			return result, ctx.Err()
		}
		resp, err := push.SendNotificationWithContext(ctx, payload, &s, &push.Options{HTTPClient: k.client, Subscriber: k.config.Contact, VAPIDPublicKey: k.config.PublicKey, VAPIDPrivateKey: k.config.PrivateKey, TTL: 3600})
		if err != nil {
			result.Failed++
			continue
		}
		resp.Body.Close()
		switch {
		case resp.StatusCode == 404 || resp.StatusCode == 410:
			_, err = k.db.ExecContext(ctx, "DELETE FROM devices WHERE endpoint=? AND auth=?", s.Endpoint, s.Keys.Auth)
			if err != nil {
				return result, err
			}
			result.Expired++
		case resp.StatusCode/100 == 2:
			result.Accepted++
		default:
			result.Failed++
		}
	}
	return result, ctx.Err()
}
