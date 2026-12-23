import { createRoot } from 'react-dom/client'
import { createBrowserRouter, redirect, RouterProvider } from 'react-router'
import { Layout } from './components/layout/Layout'
import { startAnalytics } from './lib/analytics'
import { t } from './lib/i18n'
import { Character } from './pages/Character'
import { Characters } from './pages/Characters'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { Pattern } from './pages/Pattern'
import { Patterns } from './pages/Patterns'
import { Team } from './pages/Team'
import { Teams } from './pages/Teams'
import { Updates } from './pages/Updates'
import './index.css'

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/characters', element: <Characters /> },
      { path: '/character', element: <Character /> },
      { path: '/patterns', element: <Patterns /> },
      { path: '/pattern', element: <Pattern /> },
      { path: '/teams', element: <Teams /> },
      { path: '/dps-report', element: <Teams report /> },
      { path: '/team', element: <Team /> },
      { path: '/updates', element: <Updates /> },
      {
        // 旧链接 xxx.html?id= 继续可用
        path: '*',
        loader: ({ request }) => {
          const url = new URL(request.url)
          if (!url.pathname.endsWith('.html')) return null
          return redirect(url.pathname.replace(/(\/index)?\.html$/, '') + url.search || '/')
        },
        element: <NotFound />,
      },
    ],
  },
])

startAnalytics()
document.title = t('星塔旅人配队一览')
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />)
