package pwakit

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"

	push "github.com/SherClockHolmes/webpush-go"
)

type transport struct{ paths []string }

func (tr *transport) Do(r *http.Request) (*http.Response, error) {
	tr.paths = append(tr.paths, r.URL.Path)
	status := 201
	if r.URL.Path == "/expired" {
		status = 410
	}
	if r.URL.Path == "/retry" {
		status = 503
	}
	return &http.Response{StatusCode: status, Body: http.NoBody}, nil
}
func TestPreferences(t *testing.T) {
	priv, pub, err := push.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	k, err := Open(":memory:", Config{Name: "Demo", Contact: "test@example.org", PublicKey: pub, PrivateKey: priv, Topics: []Topic{{ID: "a", Label: "A"}, {ID: "b", Label: "B"}}, UserID: func(r *http.Request) string { return r.Header.Get("Test-User") }})
	if err != nil {
		t.Fatal(err)
	}
	defer k.Close()
	tr := &transport{}
	k.client = tr
	_, deviceKey, _ := push.GenerateVAPIDKeys()
	device := func(user, path string, topics []string, want int) string {
		t.Helper()
		sub := push.Subscription{Endpoint: "https://fcm.googleapis.com/" + path, Keys: push.Keys{Auth: "AAAAAAAAAAAAAAAAAAAAAA", P256dh: deviceKey}}
		if path == "local" {
			sub.Endpoint = "https://localhost/test"
		}
		data, _ := json.Marshal(map[string]any{"subscription": sub, "topics": topics})
		r := httptest.NewRequest("POST", "/pwa/device", bytes.NewReader(data))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-PWA-Kit", "1")
		r.Header.Set("Test-User", user)
		w := httptest.NewRecorder()
		k.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%d %s", w.Code, w.Body)
		}
		return w.Body.String()
	}
	device("", "one", []string{"a"}, 401)
	device("jo", "local", []string{"a"}, 400)
	device("jo", "one", []string{"unknown"}, 400)
	device("jo", "one", []string{"a", "b"}, 200)
	device("jo", "one", []string{"a"}, 200)
	if device("jo", "one", nil, 200) != `["a"]` || device("lee", "one", nil, 200) != "[]" {
		t.Fatal("preferences or isolation")
	}
	device("lee", "two", []string{"a"}, 200)
	device("jo", "three", []string{"b"}, 200)
	ctx := context.Background()
	m := Message{Title: "Ping"}
	res, err := k.SendTo(ctx, "jo", "a", m)
	if err != nil || res.Accepted != 1 || !reflect.DeepEqual(tr.paths, []string{"/one"}) {
		t.Fatal(res, err, tr.paths)
	}
	device("jo", "one", []string{}, 200)
	device("lee", "expired", []string{"a"}, 200)
	device("lee", "retry", []string{"a"}, 200)
	res, err = k.Broadcast(ctx, "a", m)
	if err != nil || res != (Result{1, 1, 1}) {
		t.Fatal(res, err)
	}
	res, err = k.Broadcast(ctx, "a", m)
	if err != nil || res != (Result{1, 0, 1}) {
		t.Fatal(res, err)
	}
	if _, err = k.Broadcast(ctx, "a", Message{Title: "bad", URL: "//example.org"}); err == nil {
		t.Fatal("external redirect")
	}
	for _, path := range []string{"config", "assets/kit.js", "assets/push.js"} {
		w := httptest.NewRecorder()
		k.ServeHTTP(w, httptest.NewRequest("GET", "/pwa/"+path, nil))
		b, _ := io.ReadAll(w.Body)
		if w.Code != 200 || bytes.Contains(b, []byte(priv)) {
			t.Fatal(path, w.Code)
		}
	}
}

func TestLocalInstall(t *testing.T) {
	dir := t.TempDir()
	icon, err := os.ReadFile("cmd/pwa-kit/demo/plane.png")
	if err != nil {
		t.Fatal(err)
	}
	c := Config{Name: "Demo", Contact: "demo@example.com", Topics: []Topic{{ID: "news", Label: "News"}}, Install: &Install{IconPNG: icon, StartURL: "/alerts"}}
	k, err := OpenLocal(dir, c)
	if err != nil {
		t.Fatal(err)
	}
	key := k.config.PublicKey
	k.Close()
	k, err = OpenLocal(dir, c)
	if err != nil {
		t.Fatal(err)
	}
	defer k.Close()
	if key != k.config.PublicKey {
		t.Fatal("VAPID changed on restart")
	}
	mux := http.NewServeMux()
	k.Mount(mux)
	for _, path := range []string{"/pwa/manifest.webmanifest", "/sw.js", "/pwa/icon-180.png", "/pwa/icon-192.png", "/pwa/icon-512.png"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 200 {
			t.Fatal(path, w.Code)
		}
		if strings.HasSuffix(path, "png") {
			info, err := png.DecodeConfig(w.Body)
			if err != nil || info.Width != info.Height || fmt.Sprintf("/pwa/icon-%d.png", info.Width) != path {
				t.Fatal(path, err)
			}
		} else if strings.Contains(path, "manifest") && !strings.Contains(w.Body.String(), `"start_url":"/alerts"`) {
			t.Fatal(w.Body.String())
		}
	}
}
