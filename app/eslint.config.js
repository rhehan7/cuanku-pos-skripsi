// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // Aturan tumpukan halaman (CLAUDE.md): ketukan ganda tidak boleh membuka halaman yang sama dua kali. router.push
      // selalu menambah halaman baru, sedangkan router.navigate tidak menumpuk halaman yang sama (temuan pemilik
      // 05/11/2026: Dashboard dobel setelah baris Pratinjau terketuk dua kali).
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='router'][callee.property.name='push']",
          message: 'Pakai router.navigate (ketukan ganda tidak menumpuk halaman yang sama), bukan router.push.',
        },
      ],
    },
  },
]);
