/// <reference types="vite/client" />
import {
  HeadContent,
  Link,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'
import * as React from 'react'
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary'
import { NotFound } from '~/components/NotFound'
import { ThemeToggle } from '~/components/theme-toggle'
import { getThemeServerFn } from '~/lib/theme'
import appCss from '~/styles/app.css?url'
import transliterateCSS from "react-transliterate/dist/index.css?url";

import { seo } from '~/utils/seo'
import { TooltipProvider } from "~/components/ui/tooltip"
import { SidebarProvider, SidebarTrigger, useSidebar } from '~/components/ui/sidebar'


export const Route = createRootRoute({
  beforeLoad: async () => (
    { theme: await getThemeServerFn() }
  ),
  head: () => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      ...seo({
        title: 'Bulbul Studio | AI Audio Story Notebook',
        description: 'Jupyter-style notebook for the Bulbul voice agent by Sarvam AI to create multi-character audio stories.',
      }),
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'stylesheet', href: transliterateCSS },
      {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: '/apple-touch-icon.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '32x32',
        href: '/favicon-32x32.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '16x16',
        href: '/favicon-16x16.png',
      },
      { rel: 'manifest', href: '/site.webmanifest', color: '#fffff' },
      { rel: 'icon', href: '/favicon.ico' },
    ],
    scripts: [
      {
        src: '/customScript.js',
        type: 'text/javascript',
      },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
})



function RootDocument({ children }: { children: React.ReactNode }) {

  const { theme } = Route.useRouteContext();

  return (
    <html className={theme}>
      <head>
        <HeadContent />
      </head>
      <body>
        <TooltipProvider>





          <hr />
          {children}
          <TanStackRouterDevtools position="bottom-right" />
          <Scripts />
        </TooltipProvider>

      </body>
    </html>
  )
}
