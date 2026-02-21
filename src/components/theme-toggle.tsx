import { useRouteContext, useRouter } from "@tanstack/react-router"
import { setThemeServerFn } from "~/lib/theme"

export function ThemeToggle() {

    const { theme } = useRouteContext({ from: "__root__" })

    const router = useRouter();


    const toggleTheme = () => {
        const themes = ["auto", "light", "dark"] as const;
        const currentTheme = themes.includes(theme as (typeof themes)[number]) ? (theme as (typeof themes)[number]) : "auto";
        const nextTheme = themes[(themes.indexOf(currentTheme) + 1) % themes.length]
        setThemeServerFn({ data: nextTheme }).then(() => router.invalidate())
    }
    return (
        <button className=" absolute top-2 right-2"
            aria-label="Togggle Theme"
            onClick={toggleTheme}
        >
            {theme === "dark" ? "🌞" : "🌙"}
        </button>
    )
}
