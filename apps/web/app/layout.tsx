import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { LocaleProvider } from "./locale";

export const metadata: Metadata = {
	title: "Nexus",
	description: "Um espaço de trabalho para planos, projetos e progresso.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
	return (
		<html lang="pt-BR">
			<body className="antialiased">
				<LocaleProvider>{children}</LocaleProvider>
			</body>
		</html>
	);
}
