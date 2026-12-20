package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	kit "github.com/nathancoleman/pwa-kit"
)

func main() {
	dir := flag.String("data", "data", "private state directory")
	config := flag.String("config", "app.json", "app name, contact and topic settings")
	addr := flag.String("listen", "127.0.0.1:8080", "HTTP address")
	demo := flag.Bool("demo", false, "also serve a sample PWA at /")
	topic := flag.String("send", "", "broadcast to this topic and exit")
	title := flag.String("title", "", "notification title")
	body := flag.String("body", "", "notification body")
	url := flag.String("url", "/", "local link")
	flag.Parse()
	var c struct {
		kit.Config
		Icon string
	}
	read(*config, &c)
	if c.Contact == "demo@example.com" && !*demo {
		log.Fatal("set Contact to your email in the app config")
	}
	if *topic == "" && (*demo || c.Icon != "") {
		if c.Install == nil {
			c.Install = &kit.Install{}
		}
		if c.Icon != "" {
			var err error
			c.Install.IconPNG, err = os.ReadFile(filepath.Join(filepath.Dir(*config), c.Icon))
			check(err)
		} else {
			c.Install.IconPNG = plane
		}
	} else {
		c.Install = nil
	}
	k, err := kit.OpenLocal(*dir, c.Config)
	check(err)
	defer k.Close()
	if *topic != "" {
		result, err := k.Broadcast(context.Background(), *topic, kit.Message{Title: *title, Body: *body, URL: *url})
		check(err)
		fmt.Printf("%+v\n", result)
		if result.Failed > 0 {
			os.Exit(1)
		}
		return
	}
	mux := http.NewServeMux()
	k.Mount(mux)
	if *demo {
		mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(w, page)
		})

	}
	log.Printf("Listening on http://%s", *addr)
	check((&http.Server{Addr: *addr, Handler: mux, ReadTimeout: 15 * time.Second, WriteTimeout: 15 * time.Second}).ListenAndServe())
}
func read(path string, dest any) {
	b, err := os.ReadFile(path)
	check(err)
	check(json.Unmarshal(b, dest))
}
func check(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

//go:embed demo/index.html
var page string

//go:embed demo/plane.png
var plane []byte
