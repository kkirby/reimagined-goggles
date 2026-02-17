# Zero-Trust Notary

Blockchain-backed proof-of-possession. Upload any content — text, photos, files — and get a cryptographic certificate proving you held that content at a specific point in time.

**Use case:** "I had this before you. Here's proof." Song lyrics, trade secrets, photos, research — anything you need timestamped and independently verifiable.

## How It Works

1. You submit content (text, file, or pre-computed hash)
2. The server SHA-256 hashes it (content is never stored)
3. The hash is sealed into a block on an append-only hash chain
4. You get a self-contained certificate with a Merkle proof

The certificate is independently verifiable — anyone can confirm the math without trusting the server.

## Trust Model

- **Content is never stored** — only the SHA-256 hash
- **Certificates are self-contained** — verify offline with just math
- **Chain is tamper-evident** — each block links to the previous via hash
- **Merkle proofs** — prove inclusion without revealing other entries
- **Pre-computed hash mode** — hash locally, never send content to server

## Quick Start

```bash
npm install
npm run build
npm start
```

Server runs on `http://localhost:3000` by default.

## API

### Notarize

```bash
# Text content
curl -X POST http://localhost:3000/api/v1/notarize/text \
  -H "Content-Type: application/json" \
  -d '{"content": "these are my lyrics, written today"}'

# File upload
curl -X POST http://localhost:3000/api/v1/notarize/file \
  -F "file=@photo.jpg"

# Pre-computed hash (maximum privacy — content never leaves your machine)
curl -X POST http://localhost:3000/api/v1/notarize/hash \
  -H "Content-Type: application/json" \
  -d '{"hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"}'
```

### Verify

```bash
# By hash
curl http://localhost:3000/api/v1/verify/hash/<sha256-hash>

# Text content
curl -X POST http://localhost:3000/api/v1/verify/text \
  -H "Content-Type: application/json" \
  -d '{"content": "these are my lyrics, written today"}'

# File
curl -X POST http://localhost:3000/api/v1/verify/file \
  -F "file=@photo.jpg"

# Verify a certificate (full chain check)
curl -X POST http://localhost:3000/api/v1/verify/certificate \
  -H "Content-Type: application/json" \
  -d @certificate.json

# Offline verification (pure math, no chain needed)
curl -X POST http://localhost:3000/api/v1/verify/certificate/offline \
  -H "Content-Type: application/json" \
  -d '{"certificate": {...}, "content": "optional original content"}'
```

### Chain

```bash
# Chain status
curl http://localhost:3000/api/v1/chain/status

# Get block
curl http://localhost:3000/api/v1/chain/block/1

# Verify chain integrity
curl http://localhost:3000/api/v1/chain/verify
```

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Bind address |
| `DB_PATH` | `data/notary.db` | SQLite database path |
| `MAX_FILE_SIZE` | `104857600` | Max upload size (100MB) |
| `RATE_LIMIT_MAX` | `100` | Requests per window |
| `RATE_LIMIT_WINDOW` | `60000` | Rate limit window (ms) |
| `LOG_LEVEL` | `info` | Log level |
| `CORS_ORIGIN` | `true` | CORS origin |

## Testing

```bash
npm test
```

## Certificate Format

```json
{
  "version": 1,
  "notarizationId": "uuid",
  "contentHash": "sha256-hex",
  "timestamp": 1708000000000,
  "merkleRoot": "sha256-hex",
  "merkleProof": [
    { "hash": "sha256-hex", "position": "left|right" }
  ],
  "block": {
    "height": 1,
    "hash": "sha256-hex",
    "previousHash": "sha256-hex",
    "timestamp": 1708000000000
  }
}
```

To verify independently:
1. Hash your content with SHA-256 — must match `contentHash`
2. Walk `merkleProof` from `contentHash` to reconstruct `merkleRoot`
3. Compute `SHA-256(height + previousHash + merkleRoot + timestamp)` — must match `block.hash`

If all three check out, the content was sealed in that block at that time. No trust required.
