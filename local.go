package pwakit

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"

	push "github.com/SherClockHolmes/webpush-go"
)

// OpenLocal owns the VAPID keys and subscription database in a private,
// persistent directory. Use Open instead to migrate existing keys.
func OpenLocal(dir string, c Config) (*Kit, error) {
	if c.PrivateKey != "" || c.PublicKey != "" {
		return nil, errors.New("use Open for externally managed VAPID keys")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "keys.json")
	var keys struct{ PrivateKey, PublicKey string }
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		keys.PrivateKey, keys.PublicKey, err = push.GenerateVAPIDKeys()
		if err != nil {
			return nil, err
		}
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return nil, err
		}
		err = json.NewEncoder(f).Encode(keys)
		closeErr := f.Close()
		if err != nil {
			return nil, err
		}
		if closeErr != nil {
			return nil, closeErr
		}
	} else if err != nil {
		return nil, err
	} else if err = json.Unmarshal(b, &keys); err != nil {
		return nil, err
	}
	c.PublicKey, c.PrivateKey = keys.PublicKey, keys.PrivateKey
	return Open(filepath.Join(dir, "push.db"), c)
}
