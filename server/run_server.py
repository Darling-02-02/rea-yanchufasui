"""Entry point for the bundled backend (PyInstaller)."""

import argparse
import os

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="灵敏度加满的工作台 · bundled backend")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("YCFS_PORT", "8000")))
    parser.add_argument("--data-dir", default="")
    parser.add_argument("--mcp-bio", action="store_true", help="serve the bundled bioinformatics MCP on stdio")
    args = parser.parse_args()
    if args.mcp_bio:
        from app.bio_mcp import main as mcp_main

        mcp_main()
        return
    if args.data_dir:
        os.environ["YCFS_DATA_DIR"] = args.data_dir
    uvicorn.run("app.main:app", host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
