// Runs the test vectors in spec/vectors, as described in spec/README.md.
#include <BriCode.h>
#include <unity.h>

#include <map>
#include <string>
#include <vector>

#include "../support/allocations.h"
#include "../support/files.h"

using namespace bricode;

namespace {

// ------------------------------------------------------------ both sides as comparable text

std::string number(double value) {
  char text[32];
  snprintf(text, sizeof(text), "%.3f", value);
  return text;
}

const char* opName(Op op) {
  switch (op) {
    case Op::MotorRun:
      return "motor.run";
    case Op::MotorStop:
      return "motor.stop";
    case Op::LightSet:
      return "light.set";
    case Op::RgbSet:
      return "rgb.set";
    case Op::SoundPlay:
      return "sound.play";
    case Op::SoundStop:
      return "sound.stop";
    case Op::PositionSet:
      return "position.set";
    case Op::Act:
      return "act";
    case Op::StopAll:
      return "stop.all";
  }
  return "?";
}

std::string describe(uint32_t at, const Action& action, bool ok) {
  std::string text = std::to_string(at) + " " + opName(action.op) + " " + action.dev;
  if (action.op == Op::MotorRun || action.op == Op::LightSet || action.op == Op::PositionSet) {
    text += " " + std::to_string(action.value);
  }
  if (action.name != nullptr) text += std::string(" ") + action.name;
  std::map<std::string, std::string> args;
  for (uint8_t i = 0; i < action.argCount; ++i) {
    const Argument& arg = action.args[i];
    args[arg.name] = arg.text != nullptr ? arg.text : number(arg.number);
  }
  for (const auto& arg : args) text += " " + arg.first + "=" + arg.second;
  if (action.symbol != nullptr || action.reverse) text += " (not resolved)";
  return text + (ok ? "" : " failed");
}

std::string describe(JsonObjectConst action) {
  std::string text = std::to_string(action["at"].as<uint32_t>()) + " " +
                     action["op"].as<std::string>() + " " + action["dev"].as<std::string>();
  for (const char* field : {"speed", "level", "pos"}) {
    if (action[field].is<int>()) text += " " + std::to_string(action[field].as<int>());
  }
  for (const char* field : {"color", "sound", "name"}) {
    if (action[field].is<const char*>()) text += " " + action[field].as<std::string>();
  }
  std::map<std::string, std::string> args;
  for (JsonPairConst arg : action["args"].as<JsonObjectConst>()) {
    args[arg.key().c_str()] = arg.value().is<const char*>() ? arg.value().as<std::string>()
                                                            : number(arg.value().as<double>());
  }
  for (const auto& arg : args) text += " " + arg.first + "=" + arg.second;
  return text + (action["ok"] | true ? "" : " failed");
}

std::string describe(const StepPath& path) {
  std::string text = "[";
  for (uint8_t i = 0; i < path.length; ++i) {
    text += (i > 0 ? "," : "") + std::to_string(path.index[i]);
  }
  return text + "]";
}

std::string describe(const RunState& state) {
  std::string text = state.running() ? "running" : "stopped";
  for (uint8_t i = 0; i < state.ruleCount(); ++i) {
    const ActiveRule rule = state.rule(i);
    text += " rule " + std::to_string(rule.rule) + describe(rule.path);
  }
  for (uint8_t i = 0; i < state.failedCount(); ++i) {
    const FailedAction failed = state.failed(i);
    text += std::string(" failed ") + failed.dev;
    if (failed.hasRule) text += " " + std::to_string(failed.rule) + describe(failed.path);
  }
  return text;
}

std::string describeRun(JsonObjectConst run) {
  std::string text = run["state"].as<std::string>();
  for (JsonObjectConst rule : run["rules"].as<JsonArrayConst>()) {
    text += " rule " + std::to_string(rule["rule"].as<int>()) + files::text(rule["path"]);
  }
  for (JsonObjectConst failed : run["failed"].as<JsonArrayConst>()) {
    text += " failed " + failed["dev"].as<std::string>();
    if (failed["rule"].is<int>()) {
      text += " " + std::to_string(failed["rule"].as<int>()) + files::text(failed["path"]);
    }
  }
  return text;
}

// ------------------------------------------------------------------------ simulated device

class Recorder : public Host {
 public:
  bool perform(const Action& action) override {
    const allocations::Pause pause;
    const bool ok = !failing[action.dev];
    actions.push_back(describe(at, action, ok));
    return ok;
  }

  void onRunState(const RunState& state) override {
    const allocations::Pause pause;
    const std::string text = describe(state);
    if (text == reported) ++repeated;
    reported = text;
  }

  uint32_t at = 0;
  std::map<std::string, bool> failing;
  std::vector<std::string> actions;
  std::string reported = "stopped";
  int repeated = 0;
};

Event toEvent(JsonObjectConst event) {
  const std::string type = event["type"];
  const char* dev = event["dev"];
  if (type == "color") return Event::color(dev, event["color"]);
  if (type == "value") return Event::reading(dev, event["key"], event["value"]);
  if (type == "button") return Event::button(dev, event["button"]);
  return Event::custom(dev, event["name"]);
}

ErrorCode performStep(Engine& engine, JsonObjectConst step) {
  const std::string op = step["op"];
  Action action{};
  action.op = Op::StopAll;
  for (int i = 0; i <= static_cast<int>(Op::StopAll); ++i) {
    if (op == opName(static_cast<Op>(i))) action.op = static_cast<Op>(i);
  }
  action.dev = step["dev"];
  action.reverse = step["dir"] == "rev";
  for (const char* field : {"speed", "level", "pos"}) {
    if (step[field].is<const char*>()) action.symbol = step[field];
    if (step[field].is<int>()) action.value = step[field];
  }
  for (const char* field : {"color", "sound", "name"}) {
    if (step[field].is<const char*>()) action.name = step[field];
  }
  std::vector<Argument> args;
  for (JsonPairConst arg : step["args"].as<JsonObjectConst>()) {
    args.push_back({arg.key().c_str(), arg.value().as<const char*>(), arg.value().as<float>()});
  }
  action.args = args.data();
  action.argCount = static_cast<uint8_t>(args.size());
  const allocations::Watch watch;
  return engine.perform(action);
}

// ---------------------------------------------------------------------------------- runner

alignas(max_align_t) uint8_t memory[32768];
std::string current;   // file of the vector being run
uint32_t clockOffset;  // time of the first tick

void check(const std::string& expected, const std::string& actual, const std::string& what) {
  TEST_ASSERT_EQUAL_STRING_MESSAGE(expected.c_str(), actual.c_str(), what.c_str());
}

void runVector() {
  const JsonDocument vector = files::readJson(current);
  const JsonVariantConst source = vector["manifest"];
  const std::string manifest =
      source.is<const char*>()
          ? files::read("examples/manifests/" + source.as<std::string>() + ".json")
          : files::text(source);
  const std::string program = files::text(vector["program"]);

  Recorder host;
  Engine engine(host, memory, sizeof(memory));
  TEST_ASSERT_EQUAL_STRING("",
                           errorName(engine.setManifest(manifest.data(), manifest.size()).code));
  const LoadResult loaded = engine.load(program.data(), program.size());
  if (vector["program"]["level"].as<int>() > kMaxLevel) {
    // Rejected, not executed in a wrong way.
    TEST_ASSERT_EQUAL_STRING("unsupported-level", errorName(loaded.code));
    TEST_IGNORE_MESSAGE("skipped: level 3 comes with KB-03");
  }
  TEST_ASSERT_EQUAL_STRING("", errorName(loaded.code));

  allocations::count = 0;
  for (JsonObjectConst event : vector["before"].as<JsonArrayConst>()) {
    const Event converted = toEvent(event);
    const allocations::Watch watch;
    engine.notify(converted);
  }
  {
    const allocations::Watch watch;
    engine.start();
  }

  const uint32_t until = vector["until"];
  const JsonArrayConst events = vector["events"];
  const JsonArrayConst runs = vector["expect"]["run"];
  size_t comparedRuns = 0;
  size_t appliedEvents = 0;
  for (uint32_t t = 0; t <= until; t += 10) {
    host.at = t;
    for (JsonObjectConst event : events) {
      if (event["at"].as<uint32_t>() != t) continue;
      ++appliedEvents;
      const std::string type = event["type"];
      if (type == "start") {
        const allocations::Watch watch;
        engine.start();
      } else if (type == "stop") {
        const allocations::Watch watch;
        engine.stop();
      } else if (type == "do") {
        const char* error = errorName(performStep(engine, event["action"]));
        const bool failing = host.failing[event["action"]["dev"].as<std::string>()];
        TEST_ASSERT_EQUAL_STRING(failing ? "failed" : "", error);
      } else if (type == "fail") {
        host.failing[event["dev"].as<std::string>()] = event["fail"].as<bool>();
      } else {
        const Event converted = toEvent(event);
        const allocations::Watch watch;
        engine.notify(converted);
      }
    }
    {
      const allocations::Watch watch;
      engine.tick(clockOffset + t);
    }
    const std::string state = describe(engine.runState());
    check(state, host.reported, "onRunState missed a change at " + std::to_string(t));
    for (JsonObjectConst run : runs) {
      if (run["at"].as<uint32_t>() != t) continue;
      ++comparedRuns;
      check(describeRun(run), state, "run state at " + std::to_string(t));
    }
  }

  const JsonArrayConst expected = vector["expect"]["actions"];
  for (size_t i = 0; i < expected.size() || i < host.actions.size(); ++i) {
    check(i < expected.size() ? describe(expected[i].as<JsonObjectConst>()) : "nothing",
          i < host.actions.size() ? host.actions[i] : "nothing", "action " + std::to_string(i));
  }
  TEST_ASSERT_EQUAL_MESSAGE(runs.size(), comparedRuns, "run states after the last tick");
  TEST_ASSERT_EQUAL_MESSAGE(events.size(), appliedEvents, "events after the last tick");
  TEST_ASSERT_EQUAL_MESSAGE(0, host.repeated, "onRunState without a change");
#if BRICODE_COUNTS_ALLOCATIONS
  TEST_ASSERT_EQUAL_MESSAGE(0, allocations::count, "allocations after load()");
#endif
}

size_t runLevel(int level, uint32_t offset, const char* suffix) {
  clockOffset = offset;
  const std::vector<std::string> names = files::list("vectors/level" + std::to_string(level));
  for (const std::string& name : names) {
    current = name;
    UnityDefaultTestRun(runVector, (name + suffix).c_str(), __LINE__);
  }
  return names.size();
}

size_t found[4];

// Guards against vectors that silently disappear; raise the numbers when adding some.
void test_all_vectors_found() {
  TEST_ASSERT_GREATER_OR_EQUAL(20, found[1]);
  TEST_ASSERT_GREATER_OR_EQUAL(25, found[2]);
  TEST_ASSERT_GREATER_OR_EQUAL(19, found[3]);
}

}  // namespace

void setUp() {}
void tearDown() {}

int main() {
  UNITY_BEGIN();
  for (int level = 1; level <= 3; ++level) found[level] = runLevel(level, 0, "");
  // The same again while the clock overflows after half a second.
  for (int level = 1; level <= kMaxLevel; ++level) runLevel(level, 0u - 500, " (overflow)");
  RUN_TEST(test_all_vectors_found);
  printf("%d vectors executed, %d of level 3 skipped\n", static_cast<int>(found[1] + found[2]),
         static_cast<int>(found[3]));
  return UNITY_END();
}
