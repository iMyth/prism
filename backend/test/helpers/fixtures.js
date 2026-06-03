/**
 * Shared test fixtures and sample data.
 */

export const sampleApiDefinition = {
  name: 'test_api',
  display_name: 'Test API',
  description: 'A test API for unit testing',
  endpoint: {
    url: 'https://api.example.com/v1/test',
    method: 'GET',
    timeout: 30000,
  },
  auth: { type: 'bearer', config: { token: 'test-token-123' } },
  parameters: [
    { name: 'id', in: 'path', required: true, description: 'Resource ID', schema: { type: 'string' } },
    { name: 'limit', in: 'query', required: false, description: 'Page limit', schema: { type: 'integer' } },
    { name: 'body', in: 'body', required: false, schema: { type: 'object' } },
  ],
  response: {
    content_type: 'application/json',
    extract: '$.data',
    error_mapping: {
      '404': { message: 'Resource not found' },
      default: { message: 'Upstream error occurred' },
    },
  },
  rate_limit: { requests_per_minute: 60, requests_per_day: 1000 },
  circuit_breaker: { failure_threshold: 50, recovery_timeout: 30000 },
  roles: ['developer'],
  tags: ['test'],
  category: 'testing',
  status: 'active',
};

export const sampleOpenApiSpec = {
  openapi: '3.0.0',
  info: { title: 'Test API', version: '1.0.0' },
  servers: [{ url: 'https://api.example.com' }],
  paths: {
    '/users/{userId}': {
      parameters: [
        { name: 'userId', in: 'path', required: true, schema: { type: 'string' } },
      ],
      get: {
        operationId: 'getUser',
        summary: 'Get user by ID',
        parameters: [
          { name: 'include', in: 'query', required: false, schema: { type: 'string' } },
        ],
      },
      put: {
        operationId: 'updateUser',
        summary: 'Update user',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'User name' },
                  email: { type: 'string', description: 'User email' },
                },
                required: ['name'],
              },
            },
          },
        },
      },
    },
    '/items': {
      post: {
        operationId: 'createItem',
        summary: 'Create a new item',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  price: { type: 'number' },
                },
              },
            },
          },
        },
      },
    },
  },
};

export const sampleMessages = [
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user', content: 'Hello!' },
  { role: 'assistant', content: 'Hi there! How can I help you?' },
  { role: 'user', content: 'Tell me a joke.' },
];

export const sampleUser = {
  id: 'test-user',
  roles: ['developer'],
  scopes: { apis: ['test_api'], llm_proxy: true },
};

export const sampleAdminUser = {
  id: 'admin-user',
  roles: ['admin'],
  scopes: { apis: ['*'], llm_proxy: true, admin: true },
};
