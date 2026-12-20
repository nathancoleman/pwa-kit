package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"log"
	"net/http"
	"os"
	"time"

	push "github.com/SherClockHolmes/webpush-go"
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
	var c kit.Config
	read(*config, &c)
	check(os.MkdirAll(*dir, 0700))
	path := *dir + "/keys.json"
	if _, err := os.Stat(path); os.IsNotExist(err) {
		priv, pub, err := push.GenerateVAPIDKeys()
		check(err)
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		check(err)
		check(json.NewEncoder(f).Encode(map[string]string{"PrivateKey": priv, "PublicKey": pub}))
		check(f.Close())
	}
	read(path, &c)
	if c.Contact == "demo@example.com" && !*demo {
		log.Fatal("set Contact to your email in the app config")
	}
	k, err := kit.Open(*dir+"/push.db", c)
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
	mux.Handle("/pwa/", k)
	if *demo {
		mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprint(w, page)
		})
		mux.HandleFunc("GET /sw.js", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/javascript")
			fmt.Fprint(w, `importScripts('/pwa/assets/push.js')`)
		})
		mux.HandleFunc("GET /manifest.webmanifest", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/manifest+json")
			json.NewEncoder(w).Encode(map[string]any{"name": c.Name, "start_url": "/", "display": "standalone", "theme_color": "#136752", "background_color": "#136752", "icons": []map[string]string{
				{"src": "/192.png", "sizes": "192x192", "type": "image/png"}, {"src": "/512.png", "sizes": "512x512", "type": "image/png"}}})
		})
		for _, size := range []int{192, 512} {
			mux.HandleFunc(fmt.Sprintf("GET /%d.png", size), func(w http.ResponseWriter, r *http.Request) {
				img := image.NewRGBA(image.Rect(0, 0, size, size))
				for x := range size {
					for y := range size {
						dx, dy := x-size/2, y-size/2
						c := color.RGBA{19, 103, 82, 255}
						d := dx*dx + dy*dy
						if d < size*size/50 || d > size*size/14 && d < size*size/10 {
							c = color.RGBA{211, 255, 150, 255}
						}
						img.Set(x, y, c)
					}
				}
				w.Header().Set("Content-Type", "image/png")
				_ = png.Encode(w, img)
			})
		}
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

const page = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PWA Kit · Demo</title><link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/192.png">
<style>
body{margin:0;background:#eef3ed;color:#192c28;font:16px system-ui}
main{max-width:420px;margin:6vh auto;padding:0 18px}
header{display:flex;align-items:center;gap:10px;margin:0 0 20px;font-weight:700}
img{border-radius:10px}small{margin-left:auto;letter-spacing:.1em;font-size:.68rem}
pwa-settings{box-shadow:0 16px 42px #12352b0d;border-radius:22px}
#preview,dialog button{cursor:pointer;font:inherit;font-weight:600;border:0;background:none;color:#136752;display:block;margin:12px auto;padding:12px}
dialog{padding:0;background:#136752;border:none;height:100dvh;width:100vw;max-width:none;max-height:none}
dialog::backdrop{background:#136752}
dialog img{width:100%;height:100%;object-fit:contain;border-radius:0}
dialog button{position:absolute;right:16px;top:env(safe-area-inset-top,0px);background:white;border-radius:24px;padding:8px 16px}
</style>
<script type="module" src="/pwa/assets/kit.js"></script>
<main><header><img src="/192.png" width="36" height="36" alt="">PWA Kit<small>LIVE DEMO</small></header>
<pwa-settings preview-on-http worker="/sw.js"></pwa-settings><button id="preview">Preview launch screen</button></main>
<dialog aria-label="Launch screen preview"><img alt="App launch screen"><form method="dialog"><button>Close</button></form></dialog>
<script type="module">
import {splash} from "/pwa/assets/launch.js"
const dialog=document.querySelector("dialog")
const preview=document.querySelector("#preview")
preview.onclick=async()=>{
 try {
 dialog.querySelector("img").src=await splash(screen.width>screen.height)
 dialog.showModal()
 }catch {preview.textContent="Preview unavailable. Tap to retry."}
}
</script></html>`
