// Counts heap allocations of the whole program. Include in one source file per test.
#pragma once

#include <stddef.h>
#include <stdlib.h>

namespace allocations {

// Number of allocations while `watching`.
extern int count;
extern bool watching;

// Counts what the engine does in this scope.
class Watch {
 public:
  Watch() { watching = true; }
  ~Watch() { watching = false; }
};

// Leaves out what the test itself does in a callback of the engine.
class Pause {
 public:
  Pause() : before_(watching) { watching = false; }
  ~Pause() { watching = before_; }

 private:
  bool before_;
};

}  // namespace allocations

#ifdef __GLIBC__
#define BRICODE_COUNTS_ALLOCATIONS 1

namespace allocations {
int count = 0;
bool watching = false;
inline void note() {
  if (watching) ++count;
}
}  // namespace allocations

// Replaces the allocator of the C library, which operator new uses as well.
extern "C" {
void* __libc_malloc(size_t size);
void* __libc_calloc(size_t count, size_t size);
void* __libc_realloc(void* memory, size_t size);

void* malloc(size_t size) noexcept {
  allocations::note();
  return __libc_malloc(size);
}

void* calloc(size_t count, size_t size) noexcept {
  allocations::note();
  return __libc_calloc(count, size);
}

void* realloc(void* memory, size_t size) noexcept {
  allocations::note();
  return __libc_realloc(memory, size);
}
}
#else
#define BRICODE_COUNTS_ALLOCATIONS 0
namespace allocations {
int count = 0;
bool watching = false;
}  // namespace allocations
#endif
