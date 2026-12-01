const requiredVariables = [
  'BASE_URL',
  'PUBLIC_SHARE_ORIGIN',
  'FLUTTERWAVE_PUBLIC_KEY',
  'GUEST_TOKEN',
  'MMKV_ENCRYPTION_KEY',
  'WEB_CLIENT_ID',
];

const missingVariables = requiredVariables.filter(
  variableName => !process.env[variableName]?.trim(),
);

if (missingVariables.length > 0) {
  console.error(`Missing required release variables: ${missingVariables.join(', ')}`);
  process.exit(1);
}

const expectedValues = {
  BASE_URL: 'https://api.reeplay.app/api/v1',
  PUBLIC_SHARE_ORIGIN: 'https://go.reeplay.app',
};

const invalidVariables = Object.entries(expectedValues)
  .filter(([variableName, expectedValue]) => process.env[variableName] !== expectedValue)
  .map(([variableName]) => variableName);

if (invalidVariables.length > 0) {
  console.error(`Invalid production release variables: ${invalidVariables.join(', ')}`);
  process.exit(1);
}

console.log('Release environment validation passed.');
