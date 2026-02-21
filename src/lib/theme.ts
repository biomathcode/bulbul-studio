import { createServerFn } from "@tanstack/react-start";

import { getCookie, setCookie } from "@tanstack/react-start/server";

import { z } from "zod";

const StorageKey = "app-theme";

export const getThemeServerFn = createServerFn().handler(() => (getCookie(StorageKey) || "light"));

const setThemeValidator = z.enum(["auto", "light", "dark"]);

export const setThemeServerFn = createServerFn().inputValidator(setThemeValidator).handler(({ data }) => {
    setCookie(StorageKey, data);
});


