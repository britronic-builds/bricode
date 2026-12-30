// Loads the documents in spec/examples: valid ones, and invalid ones with code and place.
#include <BriCode.h>
#include <unity.h>

#include <string>

#include "../support/files.h"

using namespace bricode;

namespace {

class Nobody : public Host {
 public:
  bool perform(const Action&) override { return true; }
};

Nobody host;
alignas(max_align_t) uint8_t memory[32768];
std::string current;

// {"rule":0,"path":[1,2],"field":"speed"}, as in the runtime API.
std::string place(const LoadResult& result) {
  JsonDocument at;
  at.to<JsonObject>();
  if (result.device >= 0) at["device"] = result.device;
  if (result.rule >= 0) at["rule"] = result.rule;
  for (uint8_t i = 0; i < result.path.length; ++i) at["path"][i] = result.path.index[i];
  if (result.field != nullptr) at["field"] = result.field;
  return files::text(at);
}

LoadResult setManifest(Engine& engine, const std::string& json) {
  return engine.setManifest(json.data(), json.size());
}

LoadResult load(Engine& engine, const std::string& json) {
  return engine.load(json.data(), json.size());
}

void expectOk(const LoadResult& result) {
  const std::string text = std::string(errorName(result.code)) + " " + place(result);
  TEST_ASSERT_TRUE_MESSAGE(result.ok(), text.c_str());
}

std::string manifestNamed(const std::string& name) {
  return files::read("examples/manifests/" + name + ".json");
}

void validManifest() {
  Engine engine(host, memory, sizeof(memory));
  expectOk(setManifest(engine, files::read(current)));
}

void validProgram() {
  const size_t start = current.find("programs/") + 9;
  Engine engine(host, memory, sizeof(memory));
  expectOk(setManifest(engine, manifestNamed(current.substr(start, current.rfind('/') - start))));
  const std::string text = files::read(current);
  const LoadResult result = load(engine, text);
  if (files::readJson(current)["level"].as<int>() > kMaxLevel) {
    TEST_ASSERT_EQUAL_STRING("unsupported-level", errorName(result.code));
    TEST_ASSERT_GREATER_OR_EQUAL(0, result.rule);
    TEST_IGNORE_MESSAGE("skipped: level 3 comes with KB-03");
  }
  expectOk(result);
}

// Their mistake lies in an element of level 3, which this engine rejects as a whole. A reader
// may report any problem of a document that has several.
bool isLevel3(const std::string& name) {
  for (const char* other : {"bad-expression", "expression-too-deep", "too-many-variables"}) {
    if (name.find(std::string("program-") + other) != std::string::npos) return true;
  }
  return false;
}

void invalidExample() {
  const JsonDocument example = files::readJson(current);
  std::string text = example["text"].is<const char*>() ? example["text"].as<std::string>()
                                                       : files::text(example["document"]);
  const size_t padTo = example["padTo"];
  if (text.size() < padTo) text.resize(padTo, ' ');

  Engine engine(host, memory, sizeof(memory));
  LoadResult result;
  if (example["kind"] == "manifest") {
    result = setManifest(engine, text);
  } else {
    const JsonVariantConst manifest = example["manifest"];
    expectOk(setManifest(
        engine, manifest.is<const char*>() ? manifestNamed(manifest) : files::text(manifest)));
    result = load(engine, text);
  }
  if (isLevel3(current)) {
    TEST_ASSERT_EQUAL_STRING("unsupported-level", errorName(result.code));
    TEST_IGNORE_MESSAGE("skipped: level 3 comes with KB-03");
  }
  TEST_ASSERT_EQUAL_STRING(example["expect"]["code"].as<const char*>(), errorName(result.code));
  const JsonVariantConst at = example["expect"]["at"];
  if (!at.isUnbound()) {
    TEST_ASSERT_EQUAL_STRING(files::text(at).c_str(), place(result).c_str());
  }
}

int runAll(const char* directory, const char* prefix, void (*test)()) {
  int count = 0;
  for (const std::string& name : files::list(directory)) {
    if (name.compare(name.rfind('/') + 1, strlen(prefix), prefix) != 0) continue;
    current = name;
    UnityDefaultTestRun(test, name.c_str(), __LINE__);
    ++count;
  }
  return count;
}

int found;

void test_all_examples_found() { TEST_ASSERT_GREATER_OR_EQUAL(3 + 9 + 36, found); }

// ------------------------------------------------------------- cases without an example file

void expectProgram(const char* rules, const char* expected) {
  Engine engine(host, memory, sizeof(memory));
  expectOk(setManifest(engine, manifestNamed("train")));
  const LoadResult result = load(engine, std::string("{\"v\":1,\"rules\":") + rules + "}");
  TEST_ASSERT_EQUAL_STRING(expected,
                           (std::string(errorName(result.code)) + " " + place(result)).c_str());
}

void expectStep(const char* step, const char* expected) {
  expectProgram((std::string("[{\"when\":{\"type\":\"start\"},\"do\":[") + step + "]}]").c_str(),
                expected);
}

void test_steps() {
  const char* const ok = " {}";
  expectStep(R"({"op":"motor.run","speed":45.0})", ok);
  expectStep(R"({"op":"motor.run","speed":4.5})",
             R"(bad-field {"rule":0,"path":[0],"field":"speed"})");
  expectStep(R"({"op":"motor.run"})", R"(bad-field {"rule":0,"path":[0],"field":"speed"})");
  expectStep(R"({"op":"motor.run","speed":true})",
             R"(bad-field {"rule":0,"path":[0],"field":"speed"})");
  expectStep(R"({"op":"motor.run","speed":"slow","dir":"up"})",
             R"(bad-field {"rule":0,"path":[0],"field":"dir"})");
  expectStep(R"({"op":"motor.run","speed":{"val":"distance"}})",
             R"(unsupported-level {"rule":0,"path":[0],"field":"speed"})");
  expectStep(R"({"op":"motor.stop","dev":7})", R"(bad-field {"rule":0,"path":[0],"field":"dev"})");
  expectStep(R"({"op":"motor.stop","dev":"train1\u0000x"})",
             R"(unknown-role {"rule":0,"path":[0],"field":"dev"})");
  expectStep(R"({"op":"wait"})", R"(bad-field {"rule":0,"path":[0],"field":"time"})");
  expectStep(R"({"op":"wait","time":0.1})", ok);
  expectStep(R"({"op":"wait","time":3600})", ok);
  expectStep(R"({"op":"wait","time":0})", R"(out-of-range {"rule":0,"path":[0],"field":"time"})");
  expectStep(R"({"op":"wait","time":1e300})",
             R"(out-of-range {"rule":0,"path":[0],"field":"time"})");
  expectStep(R"({"op":"wait","time":"forever"})",
             R"(unknown-value {"rule":0,"path":[0],"field":"time"})");
  expectStep(R"({"op":"repeat","count":100,"do":[]})",
             R"(out-of-range {"rule":0,"path":[0],"field":"count"})");
  expectStep(R"({"op":"repeat","count":"twice","do":[]})",
             R"(unknown-value {"rule":0,"path":[0],"field":"count"})");
  expectStep(R"({"op":"repeat","count":2})", R"(bad-field {"rule":0,"path":[0],"field":"do"})");
  expectStep(R"({"op":"repeat","count":2,"do":[{"op":"stop.all"},{"op":"if"}]})",
             R"(unsupported-level {"rule":0,"path":[0,1]})");
  expectStep(R"({"op":"act","dev":"gate1","name":"signal","args":[]})",
             R"(bad-field {"rule":0,"path":[0],"field":"args"})");
  expectStep(R"({"op":"act","dev":"gate1","name":"signal","args":{"color":"blue","time":1}})",
             R"(unknown-value {"rule":0,"path":[0],"field":"color"})");
  expectStep(R"({"op":"act","name":"jump"})",
             R"(unknown-value {"rule":0,"path":[0],"field":"name"})");
  expectStep(R"({"op":"sound.stop"})", R"(unknown-op {"rule":0,"path":[0],"field":"op"})");
  expectStep(R"({"op":"wait.until"})", R"(bad-field {"rule":0,"path":[0],"field":"until"})");
  expectStep(R"({"op":"wait.until","until":{"type":"color","color":"pink"}})",
             R"(unknown-value {"rule":0,"path":[0],"field":"color"})");
  expectStep("7", R"(bad-field {"rule":0,"path":[0]})");
}

void test_rules() {
  expectProgram("[7]", R"(bad-field {"rule":0})");
  expectProgram("[{}]", R"(bad-field {"rule":0,"field":"when"})");
  expectProgram(R"([{"when":{"type":"start"}}])", R"(bad-field {"rule":0,"field":"do"})");
  expectProgram(R"([{"when":{"type":"start"},"mode":"later","do":[]}])",
                R"(bad-field {"rule":0,"field":"mode"})");
  expectProgram(R"([{"when":{"type":"start"},"mode":"queue","do":[]}])",
                R"(unsupported-level {"rule":0,"field":"mode"})");
  expectProgram(R"([{"when":{"type":"near","dev":"lamp1"},"do":[]}])",
                R"(missing-capability {"rule":0,"field":"dev"})");
  // The first element that needs the level is named, and other mistakes come first.
  expectProgram(R"([{"when":{"type":"timer"},"do":[]},{"when":{"type":"message"},"do":[]}])",
                R"(unsupported-level {"rule":0,"field":"when"})");
  expectProgram(R"([{"when":{"type":"timer"},"do":[]},{"when":{"type":"shake"},"do":[]}])",
                R"(unknown-trigger {"rule":1,"field":"when"})");
}

void expectText(const std::string& text, const char* code) {
  Engine engine(host, memory, sizeof(memory));
  expectOk(setManifest(engine, manifestNamed("train")));
  TEST_ASSERT_EQUAL_STRING_MESSAGE(code, errorName(load(engine, text).code),
                                   text.substr(0, 60).c_str());
}

void test_documents() {
  expectText("", "bad-json");
  expectText("[]", "bad-field");
  expectText("{\"rules\":[]}", "bad-version");
  expectText("{\"v\":\"1\",\"rules\":[]}", "bad-version");
  expectText("{\"v\":true,\"rules\":[]}", "bad-version");
  expectText(" {\"v\":1,\"rules\":[]} \r\n\t", "");
  expectText("{\"v\":1,\"rules\":[]} x", "bad-json");
  expectText("{\"v\":1,\"rules\":[],\"name\":\"\"}", "bad-field");
  // 40 characters of two bytes each.
  std::string name;
  for (int i = 0; i < 40; ++i) name += "\xC3\xBC";
  expectText("{\"v\":1,\"rules\":[],\"name\":\"" + name + "\"}", "");
  expectText("{\"v\":1,\"rules\":[],\"name\":\"" + name + "x\"}", "bad-field");
  // Nesting in unknown fields must not exhaust the stack.
  expectText("{\"v\":1,\"rules\":[],\"x\":" + std::string(5000, '[') + std::string(5000, ']') + "}",
             "too-deep");
}

void expectDevice(const char* caps, const char* expected) {
  Engine engine(host, memory, sizeof(memory));
  const LoadResult result =
      setManifest(engine, std::string(R"({"v":1,"project":{"id":"t"},"maxLevel":2,"devices":[)") +
                              R"({"role":"d1","caps":)" + caps + "}]}");
  TEST_ASSERT_EQUAL_STRING(expected,
                           (std::string(errorName(result.code)) + " " + place(result)).c_str());
}

void test_devices() {
  const char* const ok = " {}";
  expectDevice(R"({"motor":{},"laser":{"watts":[1]}})", ok);
  expectDevice(R"({})", R"(bad-field {"device":0,"field":"caps"})");
  expectDevice(R"({"motor":7})", R"(bad-field {"device":0,"field":"motor"})");
  expectDevice(R"({"motor":{"max":0}})", R"(bad-field {"device":0,"field":"motor"})");
  expectDevice(R"({"motor":{"reverse":1}})", R"(bad-field {"device":0,"field":"motor"})");
  expectDevice(R"({"motor":{"speeds":{}}})", R"(bad-field {"device":0,"field":"motor"})");
  expectDevice(R"({"motor":{"speeds":{"turbo":100}}})",
               R"(bad-field {"device":0,"field":"motor"})");
  expectDevice(R"({"light":{"levels":{"dim":101}}})", R"(bad-field {"device":0,"field":"light"})");
  expectDevice(R"({"rgb":{"colors":["red","red"]}})", R"(bad-field {"device":0,"field":"rgb"})");
  expectDevice(R"({"rgb":{"colors":[]}})", R"(bad-field {"device":0,"field":"rgb"})");
  expectDevice(R"({"buttons":{"buttons":[{}]}})", R"(bad-field {"device":0,"field":"buttons"})");
  expectDevice(R"({"position":{"positions":{"a":1},"min":5,"max":5}})",
               R"(out-of-range {"device":0,"field":"position"})");
  expectDevice(R"({"position":{"positions":{"A":1},"min":0,"max":5}})",
               R"(bad-field {"device":0,"field":"position"})");
  const auto expectUnit = [](const char* unit, const char* expected) {
    const std::string caps = std::string(R"({"distance-sensor":{"values":{"distance":{)") + unit +
                             R"("min":0,"max":100}},"near":10}})";
    expectDevice(caps.c_str(), expected);
  };
  const char* const badSensor = R"(bad-field {"device":0,"field":"distance-sensor"})";
  expectUnit(R"("unit":"cm",)", ok);
  expectUnit(R"("unit":"",)", ok);
  expectUnit("", badSensor);
  expectUnit(R"("unit":42,)", badSensor);
  expectUnit(R"("unit":"123456789",)", badSensor);
  expectDevice(R"({"custom":{}})", ok);
  expectDevice(R"({"custom":{"actions":[{"name":"a"},{"name":"a"}]}})",
               R"(duplicate-name {"device":0,"field":"custom"})");
  expectDevice(R"({"custom":{"actions":[{"name":"a","params":[{"name":"p","type":"text"}]}]}})",
               R"(bad-field {"device":0,"field":"custom"})");
  expectDevice(R"({"custom":{"events":[{"name":"a","level":1}]}})",
               R"(bad-field {"device":0,"field":"custom"})");
}

void test_lower_level_of_the_device() {
  std::string manifest = R"({"v":1,"project":{"id":"t"},"maxLevel":1,"devices":[)"
                         R"({"role":"d1","caps":{"light":{}}}]})";
  Engine engine(host, memory, sizeof(memory));
  expectOk(setManifest(engine, manifest));
  const std::string row = R"({"v":1,"rules":[{"when":{"type":"start"},"do":[)";
  expectOk(load(engine, row + R"({"op":"repeat","count":6,"do":[{"op":"light.set",)"
                              R"("level":"dim"}]}]}]})"));
  LoadResult result = load(engine, row + R"({"op":"repeat","count":7,"do":[]}]}]})");
  TEST_ASSERT_EQUAL_STRING("unsupported-level", errorName(result.code));
  result = load(engine, row + R"({"op":"light.set","level":50}]}]})");
  TEST_ASSERT_EQUAL_STRING("unsupported-level", errorName(result.code));
  TEST_ASSERT_EQUAL_STRING(R"({"rule":0,"path":[0],"field":"level"})", place(result).c_str());
}

void test_program_without_manifest_is_rejected() {
  Engine engine(host, memory, sizeof(memory));
  TEST_ASSERT_EQUAL_STRING("unsupported-level",
                           errorName(load(engine, R"({"v":1,"rules":[]})").code));
}

// Every size up to the one that is enough: rejected cleanly and nothing written behind it.
void test_too_little_memory() {
  const std::string manifest = manifestNamed("train");
  const std::string program = files::read("examples/programs/train/2-red-means-stop.json");
  Engine reference(host, memory, sizeof(memory));
  expectOk(setManifest(reference, manifest));
  const size_t manifestSize = reference.memoryUsed();
  expectOk(load(reference, program));
  const size_t programSize = reference.memoryUsed();
  TEST_ASSERT_GREATER_THAN(manifestSize, programSize);

  for (size_t size = 0; size <= programSize; ++size) {
    memset(memory, 0xA5, programSize + 64);
    Engine engine(host, memory, size);
    const LoadResult first = setManifest(engine, manifest);
    TEST_ASSERT_EQUAL_STRING(size < manifestSize ? "too-large" : "", errorName(first.code));
    if (first.ok()) {
      const LoadResult second = load(engine, program);
      TEST_ASSERT_EQUAL_STRING(size < programSize ? "too-large" : "", errorName(second.code));
    }
    TEST_ASSERT_EACH_EQUAL_HEX8(0xA5, memory + size, 64);
  }
}

void test_unaligned_memory() {
  for (size_t shift = 1; shift < 16; ++shift) {
    Engine engine(host, memory + shift, sizeof(memory) - shift);
    expectOk(setManifest(engine, manifestNamed("arm")));
    expectOk(load(engine, files::read("examples/programs/arm/2-pick-and-place.json")));
  }
}

}  // namespace

void setUp() {}
void tearDown() {}

int main() {
  UNITY_BEGIN();
  found += runAll("examples/manifests", "", validManifest);
  found += runAll("examples/programs", "", validProgram);
  found += runAll("examples/invalid", "program-", invalidExample);
  found += runAll("examples/invalid", "manifest-", invalidExample);
  RUN_TEST(test_all_examples_found);
  RUN_TEST(test_steps);
  RUN_TEST(test_rules);
  RUN_TEST(test_documents);
  RUN_TEST(test_devices);
  RUN_TEST(test_lower_level_of_the_device);
  RUN_TEST(test_program_without_manifest_is_rejected);
  RUN_TEST(test_too_little_memory);
  RUN_TEST(test_unaligned_memory);
  return UNITY_END();
}
