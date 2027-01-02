import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";

let fontsLoaded = false;

export const FONT_FAMILY_SANS =
  '"Resource Han Rounded CN", "Noto Sans CJK SC", "Noto Sans CJK JP", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Yu Gothic UI", "Segoe UI", "DejaVu Sans", sans-serif';
export const FONT_FAMILY_NUM =
  '"Torus", "Resource Han Rounded CN", "Segoe UI", "Noto Sans", "DejaVu Sans", "Noto Sans CJK SC", "Noto Sans CJK JP", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';

const BUNDLED_FONT_ALIASES: Array<{ pattern: RegExp; family: string }> = [
  { pattern: /^ResourceHanRoundedCN.*\.(ttf|otf|ttc)$/i, family: "Resource Han Rounded CN" },
  { pattern: /^Torus.*\.(ttf|otf|ttc)$/i, family: "Torus" },
];

function loadBundledFontsFromDir(dir: string): void {
  if (!dir || !existsSync(dir)) return;
  try {
    GlobalFonts.loadFontsFromDir(dir);
  } catch {
    // Ignore directory scan failures
  }
  try {
    for (const file of readdirSync(dir)) {
      for (const rule of BUNDLED_FONT_ALIASES) {
        if (rule.pattern.test(file)) {
          try {
            GlobalFonts.registerFromPath(join(dir, file), rule.family);
          } catch {
            // Ignore individual alias registration failures
          }
        }
      }
    }
  } catch {
    // Ignore directory read failures
  }
}

export function ensureFontsLoaded(): void {
  if (fontsLoaded) return;
  fontsLoaded = true;

  const bundledFontDirs = new Set<string>();
  if (process.env.B50_FONTS_DIR?.trim()) {
    bundledFontDirs.add(resolve(process.env.B50_FONTS_DIR.trim()));
  }
  bundledFontDirs.add(resolve(process.cwd(), "assets", "fonts"));
  if (typeof __dirname === "string" && __dirname) {
    bundledFontDirs.add(resolve(__dirname, "..", "assets", "fonts"));
  }
  for (const dir of bundledFontDirs) {
    loadBundledFontsFromDir(dir);
  }

  const fontDirs = [
    "/usr/share/fonts/opentype/noto",
    "/usr/share/fonts/truetype/noto",
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/noto-cjk",
    "C:\\Windows\\Fonts",
  ];
  if (process.platform === "darwin") {
    fontDirs.push("/Library/Fonts", join(homedir(), "Library", "Fonts"));
  }

  for (const dir of fontDirs) {
    if (existsSync(dir)) {
      try {
        GlobalFonts.loadFontsFromDir(dir);
      } catch {
        // Ignore individual font directory scan failures
      }
    }
  }
}
