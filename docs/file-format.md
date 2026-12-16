# Saved data formats

All of this lives in your browser (see [architecture](architecture.md#storage)). Backups are plain JSON.

## Project document (`p:<id>`)

```jsonc
{
  "v": 1,
  "id": "m3k9x2ab",
  "name": "Yousef keychain",
  "updated": 1765890000000,
  "doc": {
    // the "job"
    "product": "keychain",
    "text": "يوسف",
    "text2": "",
    "size": "M",
    "symbol": "none",
    "color": "blue",
    "strip": true,
    "thicken": true,
    "selected": {
      "keychain": "linked",
      "bagtag": "tagClassic",
      "bookmark": "markClassic",
      "nameplate": "wedgeRaised",
    },
    "fonts": { "linked": "baloo" }, // style → font id (missing = the style's recommended font)
    "params": { "keychain": { "holeD": 5 } }, // product → overrides of its advanced parameters
    "tweaks": {},
    "customer": "",
    "priceOverride": null,
  },
}
```

Parameter keys and ranges are defined in `src/core/products.js`.

## Backup file

```jsonc
{
  "app": "nameforge",
  "version": 1,
  "exported": "2026-12-16T12:00:00.000Z",
  "settings": {/* printer, prices, colours … */},
  "orders": [/* order objects, each with the job that made it */],
  "projects": [/* project documents */],
  "index": [/* library index */],
  "fonts": [{ "id": "u1-abc", "name": "My font", "b64": "…" }],
}
```

Restoring refuses files whose `app` is not `nameforge` or whose `version` is newer than the app understands.
