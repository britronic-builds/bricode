// The version macros agree with each other.
#include <BriCode.h>
#include <stdio.h>
#include <unity.h>

void setUp() {}
void tearDown() {}

static void test_version_string_matches_numbers() {
  char expected[16];
  snprintf(expected, sizeof(expected), "%d.%d.%d", BRICODE_VERSION_MAJOR, BRICODE_VERSION_MINOR,
           BRICODE_VERSION_PATCH);
  TEST_ASSERT_EQUAL_STRING(expected, BRICODE_VERSION);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_version_string_matches_numbers);
  return UNITY_END();
}
