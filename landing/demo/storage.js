// An opaque-origin frame has no browser storage. Reset both stores on reload.
for (const name of ["localStorage", "sessionStorage"]) {
  const store = Object.create(null);
  Object.defineProperties(store, {
    getItem: { value: (key) => store[key] ?? null },
    setItem: {
      value: (key, value) => {
        store[key] = String(value);
      },
    },
    removeItem: {
      value: (key) => {
        delete store[key];
      },
    },
  });
  Object.defineProperty(window, name, { value: store });
}
localStorage.mode = "changes";
