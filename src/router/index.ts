import { createRouter, createWebHistory } from 'vue-router'
import './meta'

// Route params must be opaque IDs only: never names, ID numbers or health data.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/features/auth/LoginView.vue'),
      meta: { public: true },
    },
    {
      path: '/',
      name: 'home',
      component: () => import('@/features/home/HomeView.vue'),
    },
    {
      path: '/access-denied',
      name: 'access-denied',
      component: () => import('@/features/home/AccessDeniedView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/features/home/NotFoundView.vue'),
      meta: { public: true },
    },
  ],
})

export default router
