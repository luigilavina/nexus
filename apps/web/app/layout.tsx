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

export const metadata: Metadata = {
	title: "Unfoldd",
	description: "Um espaço de trabalho para planos, projetos e progresso.",
	applicationName: "Unfoldd",
};

export default function RootLayout({ children }: { children: ReactNode }) {
	return (
		<html lang="pt-BR" suppressHydrationWarning>
			<head>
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
