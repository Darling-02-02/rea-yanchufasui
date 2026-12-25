# Bundled skill library

`skills_library.json.gz` contains the 2436-skills bioinformatics library captured from the target
site's public skill library during reverse engineering (`/YCFS_APP/api/skills`, actions `list` and
`detail`), normalized for this workbench:

- `id`: `ycfs-<source id>` (stable; original numeric id kept in `source_id`)
- `name`, `category`, `tags`, `description`, `body`
- `author` normalized to `内置`, `builtin = 1`, `price = 0`

17 categories, 2436 skills, 29.7 MB of Markdown bodies (10.6 MB gzip). Loaded at startup by
`app.skill_library` and mirrored into SQLite; every skill is included and free to mount.

Capture script and raw JSON live outside this repository under
`rea-YCFS/skills-scrape/` (scratch). One paid listing without readable body in the public pool was
not included.
