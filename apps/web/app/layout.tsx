import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "./globals.css";
import { LocaleProvider } from "./locale";
import { ThemeProvider } from "./theme";

const initializeTheme = `try {
	const saved = localStorage.getItem("nexus.theme");
	const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
	document.documentElement.dataset.theme = saved === "dark" || (saved !== "light" && prefersDark) ? "dark" : "light";
} catch {
	document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}`;

const garetFonts = [
	{ file: "Garet-Book.otf", weight: 400 },
	{ file: "Garet-Heavy.otf", weight: 800 },
] as const;
const garetPath = "/fonts/garet";

function getGaretStyles() {
	const directory = join(process.cwd(), "public", "fonts", "garet");
	if (!garetFonts.every(({ file }) => existsSync(join(directory, file)))) return null;

	return garetFonts.map(({ file, weight }) => `
		@font-face {
			font-family: "Garet Web";
			src: url("${garetPath}/${file}") format("opentype");
			font-style: normal;
			font-weight: ${weight};
			font-display: swap;
		}
	`).join("");
}

export const metadata: Metadata = {
	title: "Unfoldd",
	description: "Um espaço de trabalho para planos, projetos e progresso.",
	applicationName: "Unfoldd",
};

export default function RootLayout({ children }: { children: ReactNode }) {
	const garetStyles = getGaretStyles();
	return (
		<html lang="pt-BR" suppressHydrationWarning>
			<head>
				{garetStyles ? <style id="unfoldd-garet-fonts">{garetStyles}</style> : null}
				<Script id="nexus-theme-initialize" strategy="beforeInteractive">
					{initializeTheme}
				</Script>
			</head>
			<body className="antialiased">
				<ThemeProvider>
					<LocaleProvider>{children}</LocaleProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
