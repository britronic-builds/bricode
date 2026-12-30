// Reads files from spec/ for the host tests.
#pragma once

#include <ArduinoJson.h>
#include <stdio.h>
#include <stdlib.h>

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <vector>

namespace files {

inline std::string specPath(const std::string& name) {
  return std::string(BRICODE_SPEC_DIR) + "/" + name;
}

inline std::string read(const std::string& name) {
  std::ifstream file(specPath(name), std::ios::binary);
  if (!file) {
    printf("cannot read %s\n", specPath(name).c_str());
    exit(1);
  }
  return std::string(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
}

inline JsonDocument readJson(const std::string& name) {
  JsonDocument document;
  const DeserializationError error =
      deserializeJson(document, read(name), DeserializationOption::NestingLimit(100));
  if (error) {
    printf("%s: %s\n", name.c_str(), error.c_str());
    exit(1);
  }
  return document;
}

// All .json files below a directory of spec/, sorted, relative to spec/.
inline std::vector<std::string> list(const std::string& directory) {
  namespace fs = std::filesystem;
  std::vector<std::string> names;
  std::error_code error;
  for (fs::recursive_directory_iterator it(specPath(directory), error), end; it != end;
       it.increment(error)) {
    if (it->path().extension() == ".json") {
      names.push_back(fs::relative(it->path(), BRICODE_SPEC_DIR).generic_string());
    }
  }
  std::sort(names.begin(), names.end());
  return names;
}

inline std::string text(JsonVariantConst value) {
  std::string result;
  serializeJson(value, result);
  return result;
}

}  // namespace files
