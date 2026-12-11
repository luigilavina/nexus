"use client";

import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

export type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "nexus.theme";

interface ThemeContextValue {
	ready: boolean;
	theme: Theme;
	toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
	ready: false,
	theme: "light",
	toggleTheme: () => {},
});

function readSavedTheme(): Theme | null {
	try {
		const value = window.localStorage.getItem(THEME_STORAGE_KEY);
		return value === "light" || value === "dark" ? value : null;
	} catch {
		return null;
	}
}

function systemTheme(prefersDark: boolean): Theme {
	return prefersDark ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setTheme] = useState<Theme>("light");
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		const apply = (nextTheme: Theme) => {
			document.documentElement.dataset.theme = nextTheme;
			setTheme(nextTheme);
		};

		apply(readSavedTheme() ?? systemTheme(media.matches));
		setReady(true);

		const onSystemPreferenceChange = (event: MediaQueryListEvent) => {
			if (readSavedTheme() === null) apply(systemTheme(event.matches));
		};
		const onStorageChange = (event: StorageEvent) => {
			if (event.key !== THEME_STORAGE_KEY) return;
			apply(
				event.newValue === "light" || event.newValue === "dark"
					? event.newValue
					: systemTheme(media.matches),
			);
		};

		media.addEventListener("change", onSystemPreferenceChange);
		window.addEventListener("storage", onStorageChange);
		return () => {
			media.removeEventListener("change", onSystemPreferenceChange);
			window.removeEventListener("storage", onStorageChange);
		};
	}, []);

	const toggleTheme = useCallback(() => {
		const nextTheme = theme === "dark" ? "light" : "dark";
		document.documentElement.dataset.theme = nextTheme;
		setTheme(nextTheme);
		try {
			window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
		} catch {
			// Keep the current page usable when browser storage is unavailable.
		}
	}, [theme]);

	const value = useMemo(
		() => ({ ready, theme, toggleTheme }),
		[ready, theme, toggleTheme],
	);
	return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
	return useContext(ThemeContext);
}
