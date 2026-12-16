import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    redirect: '/projects'
  },
  {
    path: '/',
    component: () => import('../layouts/DefaultLayout.vue'),
    children: [
      { path: 'projects', name: 'projects', meta: { title: "Projects" }, component: () => import('../pages/Projects.vue') },
      { path: 'settings', name: 'settings', meta: { title: "Settings" }, component: () => import('../pages/Settings.vue') },
      { path: 'transfer', name: 'transfer', meta: { title: 'Import / Export' }, component: () => import('../pages/Transfer.vue') },
    ]
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.afterEach(to => {
  document.title = to.meta.title
})

export default router
