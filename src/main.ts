import './styles/base.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { installAuth } from './router/guard'

const app = createApp(App)

app.use(createPinia())
installAuth(router)
app.use(router)

app.mount('#app')
