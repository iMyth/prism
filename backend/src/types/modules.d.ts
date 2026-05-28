/**
 * Type declarations for untyped third-party modules.
 */
declare module 'opossum' {
  interface CircuitBreakerOptions {
    timeout?: number;
    errorThresholdPercentage?: number;
    resetTimeout?: number;
    volumeThreshold?: number;
  }

  class CircuitBreaker {
    constructor(action: (...args: any[]) => Promise<any>, options?: CircuitBreakerOptions);
    fire(...args: any[]): Promise<any>;
    on(event: string, listener: () => void): void;
    open(): void;
    close(): void;
    shutdown(): void;
  }

  export default CircuitBreaker;
}
