#!/bin/sh
set -eu
/cli/node_modules/.bin/prisma migrate deploy
exec node server.js
