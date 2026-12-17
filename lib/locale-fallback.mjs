const proxyCache = new WeakMap();

function wrapLocaleTree(value) {
  if (value === null || typeof value !== 'object') return value;
  const cached = proxyCache.get(value);
  if (cached) return cached;

  const proxy = new Proxy(value, {
    get(target, property, receiver) {
      if (
        typeof property === 'string' &&
        !Reflect.has(target, property) &&
        Reflect.has(target, 'en')
      ) {
        return wrapLocaleTree(Reflect.get(target, 'en', receiver));
      }
      return wrapLocaleTree(Reflect.get(target, property, receiver));
    },
  });

  proxyCache.set(value, proxy);
  return proxy;
}

/**
 * Adds a read-only English fallback to nested locale dictionaries.
 * Missing translations resolve to the existing English copy instead of
 * rendering undefined values or breaking a view.
 */
export function withLocaleTreeFallback(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('A locale dictionary object is required.');
  }
  return wrapLocaleTree(value);
}
