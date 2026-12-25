import { createApp, watchEffect } from 'vue'
import { createVuetify } from 'vuetify'
import { aliases, mdi } from 'vuetify/iconsets/mdi'
import { zhHans, en } from 'vuetify/locale'
import { createI18n } from 'vue-i18n'
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import Studio from './views/Studio/Studio.vue'
import { messages } from './i18n'

const i18n = createI18n({ legacy: false, locale: 'zh-CN', fallbackLocale: 'zh-CN', messages })
const vuetify = createVuetify({
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  locale: { locale: 'zhHans', messages: { zhHans, en } },
  theme: {
    defaultTheme: 'light',
    themes: {
      light: {
        colors: {
          primary: '#086556',
          secondary: '#456760',
          background: '#f4f7f6',
          surface: '#ffffff',
          'on-surface': '#192e2a',
        },
      },
    },
  },
  defaults: {
    VBtn: { rounded: 'lg', elevation: 0 },
    VSelect: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto', color: 'primary' },
    VTextField: {
      variant: 'outlined',
      density: 'comfortable',
      hideDetails: 'auto',
      color: 'primary',
    },
    VDialog: { maxWidth: 520 },
    VCard: { rounded: 'xl', elevation: 0 },
    VSlider: { color: 'primary', hideDetails: true, thumbSize: 15 },
  },
})
watchEffect(() => {
  const lang = i18n.global.locale.value
  document.documentElement.lang = lang
  document.title = [i18n.global.t('app.title'), i18n.global.t('app.subtitle')].join(' · ')
  vuetify.locale.current.value = lang === 'zh-CN' ? 'zhHans' : 'en'
})
createApp(Studio).use(vuetify).use(i18n).mount('#app')
