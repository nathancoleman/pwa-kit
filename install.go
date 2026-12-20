package pwakit

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"regexp"
	"strings"

	"golang.org/x/image/draw"
)

// Install supplies optional metadata for a root-mounted web app.
// Existing PWAs can continue to serve their own manifest and worker.
type Install struct {
	StartURL   string
	IconPNG    []byte `json:"-"`
	Background string
	Theme      string
}

var hexColor = regexp.MustCompile("^#[0-9a-fA-F]{6}$")

func (app Install) register(mux *http.ServeMux, name string) error {
	if app.StartURL == "" {
		app.StartURL = "/"
	}
	if !regexp.MustCompile("^/[a-zA-Z0-9_/-]*$").MatchString(app.StartURL) || strings.HasPrefix(app.StartURL, "//") {
		return errors.New("start URL must be a local path")
	}
	if app.Background == "" {
		app.Background = "#ffffff"
	}
	if app.Theme == "" {
		app.Theme = app.Background
	}
	if !hexColor.MatchString(app.Background) || !hexColor.MatchString(app.Theme) {
		return errors.New("use #RRGGBB colors")
	}
	info, err := png.DecodeConfig(bytes.NewReader(app.IconPNG))
	if err != nil || info.Width != info.Height || info.Width < 512 || info.Width > 4096 {
		return errors.New("app icon must be a square PNG from 512 to 4096 pixels")
	}
	src, err := png.Decode(bytes.NewReader(app.IconPNG))
	if err != nil {
		return err
	}
	var icons []map[string]string
	for _, size := range []int{180, 192, 512} {
		dst := image.NewRGBA(image.Rect(0, 0, size, size))
		draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Src, nil)
		var data bytes.Buffer
		if err := png.Encode(&data, dst); err != nil {
			return err
		}
		path := fmt.Sprintf("/pwa/icon-%d.png", size)
		mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "image/png")
			w.Write(data.Bytes())
		})
		icons = append(icons, map[string]string{"src": path, "type": "image/png", "sizes": fmt.Sprintf("%dx%d", size, size)})
	}
	mux.HandleFunc("GET /pwa/manifest.webmanifest", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/manifest+json")
		json.NewEncoder(w).Encode(map[string]any{"name": name, "start_url": app.StartURL, "scope": "/", "display": "standalone", "background_color": app.Background, "theme_color": app.Theme, "icons": icons})
	})
	return nil
}

// Mount registers the SDK and a basic push worker. For an existing worker,
// mount only /pwa/ and import push.js in the app's worker instead.
func (k *Kit) Mount(mux *http.ServeMux) {
	mux.Handle("/pwa/", k)
	mux.HandleFunc("GET /sw.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/javascript")
		fmt.Fprint(w, `importScripts('/pwa/assets/push.js')`)
	})
}
