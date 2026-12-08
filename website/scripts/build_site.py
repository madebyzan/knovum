#!/usr/bin/env python3
"""Single-source build, verification, and staging pipeline for the static Knovum website."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
WEBSITE_ROOT = SCRIPTS_DIR.parent
REPO_ROOT = WEBSITE_ROOT.parent

sys.path.insert(0, str(SCRIPTS_DIR))
import generate_sitemap  # noqa: E402

ANALYTICS_TOKEN_MARKER = 'const CLOUDFLARE_WEB_ANALYTICS_TOKEN = "";'
ANALYTICS_TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
SOCIAL_CARDS = (
    ("social-card.svg", "social-card.png"),
    ("social-card-zh.svg", "social-card-zh.png"),
)
PUBLIC_ROOT_FILES = ("styles.css", "script.js", "robots.txt", "sitemap.xml")
PUBLIC_DIRS = ("assets", "guides", "zh")


def configure_analytics(token: str) -> None:
    cleaned = token.strip()
    if cleaned and not ANALYTICS_TOKEN_PATTERN.fullmatch(cleaned):
        raise ValueError("CLOUDFLARE_WEB_ANALYTICS_TOKEN has an unexpected format")
    script_path = WEBSITE_ROOT / "script.js"
    source = script_path.read_text(encoding="utf-8")
    if source.count(ANALYTICS_TOKEN_MARKER) != 1:
        raise ValueError("Cloudflare Web Analytics token marker was not found exactly once")
    updated = source.replace(
        ANALYTICS_TOKEN_MARKER,
        f"const CLOUDFLARE_WEB_ANALYTICS_TOKEN = {json.dumps(cleaned)};",
    )
    script_path.write_text(updated, encoding="utf-8")


def render_social_cards() -> None:
    shutil.copy2(REPO_ROOT / "public" / "app-icon.png", WEBSITE_ROOT / "assets" / "app-icon.png")
    for source_name, output_name in SOCIAL_CARDS:
        subprocess.run(
            [
                "rsvg-convert",
                "--width",
                "1200",
                "--height",
                "630",
                "--output",
                str(WEBSITE_ROOT / "assets" / output_name),
                str(WEBSITE_ROOT / "assets" / source_name),
            ],
            check=True,
        )


def verify_sitemap(sitemap_path: Path, base_url: str) -> None:
    pages = generate_sitemap.public_pages()
    expected_urls = {generate_sitemap.public_url(base_url, page) for page in pages}
    root = ET.parse(sitemap_path).getroot()
    namespaces = {
        "sm": generate_sitemap.HTML_NAMESPACE,
        "xhtml": generate_sitemap.XHTML_NAMESPACE,
    }
    entries = root.findall("sm:url", namespaces)
    actual_urls = {entry.findtext("sm:loc", default="", namespaces=namespaces) for entry in entries}
    if actual_urls != expected_urls:
        missing = sorted(expected_urls - actual_urls)
        unexpected = sorted(actual_urls - expected_urls)
        raise ValueError(f"sitemap mismatch; missing={missing}, unexpected={unexpected}")
    if len(entries) != len(expected_urls):
        raise ValueError("sitemap contains duplicate page URLs")
    if any("404.html" in url for url in actual_urls):
        raise ValueError("sitemap must not include 404.html")
    if not all(len(entry.findall("xhtml:link", namespaces)) == 3 for entry in entries):
        raise ValueError("every sitemap entry must declare 3 hreflang alternates")


def validate_site(base_url: str, sitemap_path: Path) -> None:
    subprocess.run(["node", "--check", str(WEBSITE_ROOT / "script.js")], check=True)
    subprocess.run(
        [
            sys.executable,
            str(SCRIPTS_DIR / "check_site.py"),
            "--require-seo-output",
            "--expected-base-url",
            base_url,
        ],
        check=True,
    )
    verify_sitemap(sitemap_path, base_url)


def stage_public_files(stage_dir: Path) -> None:
    if stage_dir.exists():
        shutil.rmtree(stage_dir)
    stage_dir.mkdir(parents=True, exist_ok=True)
    for html_file in sorted(WEBSITE_ROOT.glob("*.html")):
        shutil.copy2(html_file, stage_dir / html_file.name)
    for filename in PUBLIC_ROOT_FILES:
        shutil.copy2(WEBSITE_ROOT / filename, stage_dir / filename)
    for dirname in PUBLIC_DIRS:
        shutil.copytree(WEBSITE_ROOT / dirname, stage_dir / dirname)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True, help="Public site base URL")
    parser.add_argument("--sitemap-output", type=Path, default=WEBSITE_ROOT / "sitemap.xml")
    parser.add_argument("--robots-output", type=Path, default=WEBSITE_ROOT / "robots.txt")
    parser.add_argument("--render-social-cards", action="store_true")
    parser.add_argument("--configure-analytics", action="store_true")
    parser.add_argument("--analytics-token", default=os.environ.get("CLOUDFLARE_WEB_ANALYTICS_TOKEN", ""))
    parser.add_argument("--stage-dir", type=Path)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    base_url = generate_sitemap.parse_base_url(args.base_url)
    if args.configure_analytics:
        configure_analytics(args.analytics_token)
    if args.render_social_cards:
        render_social_cards()
    pages = generate_sitemap.public_pages()
    if not pages:
        raise SystemExit("No public HTML pages were found")
    sitemap = generate_sitemap.build_sitemap(base_url, pages)
    ET.indent(sitemap, space="  ")
    args.sitemap_output.parent.mkdir(parents=True, exist_ok=True)
    ET.ElementTree(sitemap).write(args.sitemap_output, encoding="utf-8", xml_declaration=True)
    generate_sitemap.configure_robots(base_url, args.robots_output)
    generate_sitemap.configure_html(base_url, pages)
    validate_site(base_url, args.sitemap_output)
    if args.stage_dir:
        stage_public_files(args.stage_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
