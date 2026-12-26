// Caddy, avec ses modules habituels. Le projet le fabrique lui-même : ses bibliothèques reçoivent ainsi leurs corrections
// de sécurité sans attendre la version suivante de Caddy (SEC-25).
package main

import (
	caddycmd "github.com/caddyserver/caddy/v2/cmd"

	_ "github.com/caddyserver/caddy/v2/modules/standard"
)

func main() {
	caddycmd.Main()
}
