import '@testing-library/jest-dom/vitest';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { clearHistoryState } from '@/hooks/useHistoryState';
import { server } from './mocks/server';

// Start server before all tests
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));

// Reset handlers after each test
afterEach(() => {
  server.resetHandlers();
  // MemoryRouter 的首条记录 key 永远是 'default'，不清会串到下一个用例
  clearHistoryState();
});

// Close server after all tests
afterAll(() => server.close());
