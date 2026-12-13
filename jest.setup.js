// jest.setup.js - Global mocks for native modules that do not exist under jest.
// AsyncStorage: the package ships an in-memory mock for exactly this purpose.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
