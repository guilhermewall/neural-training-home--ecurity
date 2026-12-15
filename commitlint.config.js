export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', ['api', 'repo', 'spec', 'plan']],
    'scope-empty': [2, 'never'],
  },
};
