import type { Config } from 'jest'

const config: Config = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    // The root tsconfig has no JSX or DOM settings, which component tests need
    transform: {
        '^.+\\.tsx?$': ['ts-jest', { tsconfig: { jsx: 'react-jsx', lib: ['ES2020', 'DOM'] } }],
        // next-intl and its dependencies ship ES modules only
        '^.+\\.m?js$': ['ts-jest', { tsconfig: { allowJs: true, module: 'commonjs' }, diagnostics: false }],
    },
    transformIgnorePatterns: ['/node_modules/(?!(next-intl|use-intl|intl-messageformat|@formatjs|icu-minify)/)'],
    rootDir: '../..',
    testMatch: ['<rootDir>/tests/**/*.test.ts', '<rootDir>/tests/**/*.test.tsx', '<rootDir>/apps/web/**/*.test.ts', '<rootDir>/apps/web/**/*.test.tsx'],
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/apps/web/$1',
        '^@restaurant-qr/shared$': '<rootDir>/packages/shared/src',
        '^@restaurant-qr/shared/(.*)$': '<rootDir>/packages/shared/src/$1',
    },
    setupFiles: ['<rootDir>/apps/web/jest.setup.ts'],
    // Integration tests hit a real Supabase instance; auth user CRUD + seeding
    // is slow enough that the default 5 000 ms causes cascading failures.
    testTimeout: 30_000,
    // All test files share the same local database. Running in parallel causes
    // cross-file interference: one file's resetDatabase() wipes rows another
    // file's seedTestData() just inserted, leading to FK violations.
    maxWorkers: 1,
}

export default config
