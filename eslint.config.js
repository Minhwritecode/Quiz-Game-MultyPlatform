const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['agentic-awesome-skills/**', 'src/skills/**', 'QuizPulse-main/**', 'StudyWars-master/**', 'buzrr-main/**', 'dev-quiz-battle-main/**', 'supabase/**', 'dist/**', 'coverage/**', 'node_modules/**', 'android/**', 'ios/**'] },
  {
    settings: {
      'import/resolver': {
        typescript: { project: 'tsconfig.json' },
      },
    },
  },
  // These JSX properties are native to React Three Fiber, outside the HTML DOM.
  {
    files: ['src/shared/Model3DCanvas.web.tsx', 'src/shared/visuals/*Canvas.web.tsx'],
    rules: {
      'react/no-unknown-property': ['error', { ignore: [
        'args', 'attach', 'blending', 'castShadow', 'depthWrite', 'emissive', 'emissiveIntensity',
        'flatShading', 'geometry', 'intensity', 'metalness', 'object', 'position', 'rotation',
        'roughness', 'sizeAttenuation', 'toneMapped', 'transparent', 'vertexColors', 'visible', 'wireframe',
      ] }],
    },
  },
  // Metro resolves literal asset requires inside the selected model branch.
  {
    files: ['src/composition/modelAssets.ts'],
    rules: { '@typescript-eslint/no-require-imports': ['error', { allow: ['[.]glb$'] }] },
  },
]);
