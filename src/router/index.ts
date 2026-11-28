import { createRouter, createWebHistory } from 'vue-router'

// Route params must be opaque IDs only: never names, ID numbers or health data.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/features/home/HomeView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/features/home/NotFoundView.vue'),
    },
  ],
})

export default router
