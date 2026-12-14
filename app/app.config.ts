export default defineAppConfig({
  ui: {
    colors: {
      primary: 'brand',
      neutral: 'slate'
    },
    button: {
      slots: {
        base: 'font-bold'
      }
    },
    formField: {
      slots: {
        label: 'font-bold'
      }
    },
    tabs: {
      slots: {
        trigger: 'data-[state=active]:font-bold'
      }
    }
  }
})
