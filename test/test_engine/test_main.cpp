// Behaviour that a test vector cannot express: the C++ API, time, memory and callbacks.
#include <BriCode.h>
#include <string.h>
#include <unity.h>

#include <functional>
#include <string>
#include <vector>

#include "../support/allocations.h"

using namespace bricode;

namespace {

const char kManifest[] = R"({"v":1,"project":{"id":"test"},"maxLevel":3,"devices":[
  {"role":"motor1","caps":{"motor":{"reverse":true,"max":80}}},
  {"role":"lamp1","caps":{"light":{"hold":0},"rgb":{"colors":["red","green"]}}},
  {"role":"eye1","caps":{"color-sensor":{"colors":["red","green"]},
    "distance-sensor":{"values":{"distance":{"unit":"cm","min":0,"max":100}},"near":10,"far":20}}},
  {"role":"box1","caps":{"buttons":{"buttons":[{"name":"a"},{"name":"b"}]},
    "custom":{"actions":[{"name":"mix","params":[{"name":"color","type":"color","colors":["red"]},
      {"name":"time","type":"time"},{"name":"speed","type":"speed"}]}],
      "events":[{"name":"bump"}]}}}
]})";

class TestHost : public Host {
 public:
  bool perform(const Action& action) override {
    const allocations::Pause pause;
    log += std::to_string(static_cast<int>(action.op)) + ":" + action.dev;
    if (action.name != nullptr) log += std::string(":") + action.name;
    if (action.name == nullptr) log += ":" + std::to_string(action.value);
    log += " ";
    if (onAction) onAction(action);
    return ok;
  }
  void onRunState(const RunState& state) override {
    const allocations::Pause pause;
    ++states;
    if (onState) onState(state);
  }

  // Everything since the last call.
  std::string take() {
    std::string result;
    result.swap(log);
    return result;
  }

  bool ok = true;
  int states = 0;
  std::string log;
  std::function<void(const Action&)> onAction;
  std::function<void(const RunState&)> onState;
};

struct Setup {
  explicit Setup(const std::string& rules = "") : engine(host, memory, sizeof(memory)) {
    TEST_ASSERT_TRUE(engine.setManifest(kManifest, strlen(kManifest)).ok());
    if (!rules.empty()) TEST_ASSERT_EQUAL_STRING("", load(rules));
  }

  const char* load(const std::string& rules) {
    const std::string json = "{\"v\":1,\"rules\":[" + rules + "]}";
    return errorName(engine.load(json.data(), json.size()).code);
  }

  TestHost host;
  alignas(max_align_t) uint8_t memory[8192];
  Engine engine;
};

std::string rule(const char* when, const std::string& steps) {
  return std::string("{\"when\":{\"type\":") + when + "},\"do\":[" + steps + "]}";
}

void check(const char* expected, const std::string& actual) {
  TEST_ASSERT_EQUAL_STRING(expected, actual.c_str());
}

const char kOn[] = R"({"op":"light.set","level":"bright"})";
const char kOff[] = R"({"op":"light.set","level":"off"})";
const char kWait[] = R"({"op":"wait","time":"short"})";

// --------------------------------------------------------------------------------- time

void test_wait_across_the_overflow_of_the_clock() {
  Setup t(rule("\"start\"", std::string(kOn) + "," + kWait + "," + kOff));
  t.engine.start();
  const uint32_t start = 0u - 400;
  t.engine.tick(start);
  t.engine.tick(start + 999);
  check("2:lamp1:100 ", t.host.take());
  t.engine.tick(start + 1000);
  check("2:lamp1:0 ", t.host.take());
  TEST_ASSERT_FALSE(t.engine.runState().running());
}

void test_late_tick_counts_from_itself() {
  Setup t(rule("\"start\"", std::string(kWait) + "," + kOn + "," + kWait + "," + kOff));
  t.engine.start();
  t.engine.tick(0);
  t.engine.tick(1700);
  check("2:lamp1:100 ", t.host.take());
  t.engine.tick(2699);
  check("", t.host.take());
  t.engine.tick(2700);
  check("2:lamp1:0 ", t.host.take());
}

// Even nested endless repeats without any wait do one pass per 100 ms.
void test_endless_repeats_do_not_block() {
  Setup t(rule("\"start\"", std::string(R"({"op":"repeat","count":"forever","do":[)") +
                                R"({"op":"repeat","count":1,"do":[)" + kOn +
                                R"(]},{"op":"repeat","count":1,"do":[]}]})"));
  t.engine.start();
  for (uint32_t now = 0; now < 1000; ++now) t.engine.tick(now);
  TEST_ASSERT_EQUAL(10 * strlen("2:lamp1:100 "), t.host.take().size());
}

// The clock may stand still or jump while a command has to stay.
void test_hold_across_the_overflow_of_the_clock() {
  const std::string red = R"({"op":"rgb.set","color":"red"})";
  const std::string green = R"({"op":"rgb.set","color":"green"})";
  Setup t(rule("\"start\"", red + "," + green + "," + red));
  t.engine.start();
  const uint32_t start = 0u - 200;
  t.engine.tick(start);
  t.engine.tick(start);
  t.engine.tick(start + 499);
  check("3:lamp1:red ", t.host.take());
  t.engine.tick(start + 700);
  check("3:lamp1:green ", t.host.take());
  t.engine.tick(start + 1199);
  check("", t.host.take());
  t.engine.stop();
  check("1:motor1:0 ", t.host.take());
  t.engine.tick(start + 5000);
  check("", t.host.take());
}

void test_nothing_runs_without_tick_or_program() {
  Setup t;
  t.engine.start();
  t.engine.tick(0);
  TEST_ASSERT_FALSE(t.engine.runState().running());
  check("", t.host.take());
  TEST_ASSERT_EQUAL_STRING("", t.load(rule("\"start\"", kOn)));
  t.engine.tick(10);
  t.engine.start();
  check("", t.host.take());
  TEST_ASSERT_TRUE(t.engine.runState().running());
  t.engine.tick(20);
  check("2:lamp1:100 ", t.host.take());
}

// ------------------------------------------------------------------------------ loading

void test_rejected_documents_change_nothing() {
  Setup t(rule("\"start\"", std::string(kOn) + "," + kWait + "," + kOff));
  t.engine.start();
  t.engine.tick(0);
  t.host.take();
  TEST_ASSERT_EQUAL_STRING("unknown-op", t.load(rule("\"start\"", R"({"op":"fly"})")));
  TEST_ASSERT_EQUAL_STRING("bad-json", errorName(t.engine.setManifest("{", 1).code));
  const char bad[] = R"({"v":1,"project":{"id":"x"},"maxLevel":9})";
  TEST_ASSERT_EQUAL_STRING("bad-field", errorName(t.engine.setManifest(bad, strlen(bad)).code));
  TEST_ASSERT_TRUE(t.engine.runState().running());
  t.engine.tick(1000);
  check("2:lamp1:0 ", t.host.take());
}

void test_loading_stops_the_running_program() {
  Setup t(rule("\"start\"", kWait));
  t.engine.start();
  t.engine.tick(0);
  TEST_ASSERT_EQUAL_STRING("", t.load(rule("\"start\"", kOn)));
  check("1:motor1:0 ", t.host.take());
  TEST_ASSERT_FALSE(t.engine.runState().running());

  t.engine.start();
  TEST_ASSERT_TRUE(t.engine.setManifest(kManifest, strlen(kManifest)).ok());
  check("1:motor1:0 ", t.host.take());
  t.engine.start();
  t.engine.tick(10);
  check("", t.host.take());  // the program went with the old manifest
}

void test_no_allocation_after_load() {
#if BRICODE_COUNTS_ALLOCATIONS
  {
    const allocations::Watch watch;
    free(malloc(1));
    delete new int;
  }
  TEST_ASSERT_EQUAL(2, allocations::count);  // the counter works
  allocations::count = 0;

  const char mix[] = R"({"op":"act","name":"mix","args":{"color":"red","time":"long","speed":50}})";
  Setup t(rule("\"start\"", std::string(R"({"op":"repeat","count":"forever","do":[)") + kOn + "," +
                                mix + "," + kWait + "]}") +
          "," + rule(R"("near")", std::string(kOff) + R"(,{"op":"stop.all"})"));
  t.host.ok = false;
  {
    const allocations::Watch watch;
    t.engine.start();
    for (uint32_t now = 0; now < 5000; now += 10) {
      t.engine.tick(now);
      if (now == 2000) t.engine.notify(Event::color("eye1", "red"));
      if (now == 3000) t.engine.notify(Event::reading("eye1", "distance", 5));
      if (now == 4000) t.engine.start();
      if (now == 4500) t.engine.stop();
      Action action{};
      action.op = Op::MotorRun;
      action.symbol = "fast";
      if (now % 500 == 0) t.engine.perform(action);
      const RunState state = t.engine.runState();
      for (uint8_t i = 0; i < state.ruleCount(); ++i) state.rule(i);
      for (uint8_t i = 0; i < state.failedCount(); ++i) state.failed(i);
    }
  }
  TEST_ASSERT_GREATER_THAN(0, t.host.log.size());
  TEST_ASSERT_EQUAL(0, allocations::count);
#else
  TEST_IGNORE_MESSAGE("needs glibc");
#endif
}

// ------------------------------------------------------------------------------- events

void test_wait_until_far_before_the_first_reading() {
  Setup t(rule("\"start\"", std::string(R"({"op":"wait.until","until":{"type":"far"}},)") + kOn));
  t.engine.start();
  t.engine.tick(0);
  check("2:lamp1:100 ", t.host.take());
}

// Each event is handled with the sensor state of its moment, not with the latest one.
void test_state_belongs_to_the_event() {
  Setup t(rule(R"("near")", std::string(R"({"op":"wait.until","until":{"type":"near"}},)") + kOn));
  t.engine.start();
  t.engine.tick(0);
  t.engine.notify(Event::reading("eye1", "distance", 5));
  t.engine.notify(Event::reading("eye1", "distance", 50));
  t.engine.tick(10);
  check("2:lamp1:100 ", t.host.take());
}

void test_colour_outside_the_manifest_counts_as_none() {
  Setup t(rule(R"("color","color":"red")", kOn));
  t.engine.start();
  t.engine.tick(0);
  for (const char* color : {"red", "brown", "red"}) t.engine.notify(Event::color("eye1", color));
  t.engine.tick(10);
  check("2:lamp1:100 2:lamp1:100 ", t.host.take());
}

void test_unknown_events_are_ignored() {
  Setup t(rule(R"("button","button":"a")", kOn));
  t.engine.start();
  t.engine.notify(Event::button("box1", "z"));
  t.engine.notify(Event::button("nobody", "a"));
  t.engine.notify(Event::button("lamp1", "a"));
  t.engine.notify(Event::button(nullptr, "a"));
  t.engine.notify(Event::button("box1", nullptr));
  t.engine.notify(Event::custom("box1", "a"));
  t.engine.notify(Event::reading("eye1", "weight", 1));
  t.engine.notify(Event::reading("eye1", "distance", 0.0f / 0.0f));
  t.engine.tick(0);
  check("", t.host.take());
  t.engine.notify(Event::button("box1", "a"));
  t.engine.tick(10);
  check("2:lamp1:100 ", t.host.take());
}

void test_too_many_events_keep_the_sensor_state() {
  Setup t(rule(R"("button","button":"a")", kOn) + "," + rule(R"("color","color":"red")", kOff));
  t.engine.start();
  t.engine.tick(0);
  for (int i = 0; i < 20; ++i) t.engine.notify(Event::button("box1", "a"));
  t.engine.notify(Event::color("eye1", "red"));
  t.engine.tick(10);
  TEST_ASSERT_EQUAL(Engine::kMaxPendingEvents * strlen("2:lamp1:100 "), t.host.take().size());
  // Red was too much, but the engine knows it: only the next change counts.
  t.engine.notify(Event::color("eye1", "red"));
  t.engine.tick(20);
  check("", t.host.take());
  t.engine.notify(Event::color("eye1", "none"));
  t.engine.notify(Event::color("eye1", "red"));
  t.engine.tick(30);
  check("2:lamp1:0 ", t.host.take());
}

// ---------------------------------------------------------------------- immediate actions

const char* perform(Setup& t, Op op, const char* dev, const char* text, int value = 0,
                    bool reverse = false) {
  Action action{};
  action.op = op;
  action.dev = dev;
  action.value = value;
  action.reverse = reverse;
  if (op == Op::RgbSet || op == Op::SoundPlay || op == Op::Act) {
    action.name = text;
  } else {
    action.symbol = text;
  }
  return errorName(t.engine.perform(action));
}

void test_perform_resolves_and_checks() {
  Setup t;
  TEST_ASSERT_EQUAL_STRING("", perform(t, Op::MotorRun, nullptr, "fast", 0, true));
  TEST_ASSERT_EQUAL_STRING("", perform(t, Op::LightSet, "lamp1", nullptr, 55));
  TEST_ASSERT_EQUAL_STRING("", perform(t, Op::RgbSet, "lamp1", "red"));
  check("0:motor1:-80 2:lamp1:55 3:lamp1:red ", t.host.take());

  TEST_ASSERT_EQUAL_STRING("unknown-role", perform(t, Op::MotorStop, "motor2", nullptr));
  TEST_ASSERT_EQUAL_STRING("missing-capability", perform(t, Op::SoundPlay, nullptr, "horn"));
  TEST_ASSERT_EQUAL_STRING("unknown-value", perform(t, Op::RgbSet, "lamp1", "pink"));
  TEST_ASSERT_EQUAL_STRING("bad-field", perform(t, Op::RgbSet, "lamp1", nullptr));
  TEST_ASSERT_EQUAL_STRING("out-of-range", perform(t, Op::LightSet, "lamp1", nullptr, 101));
  TEST_ASSERT_EQUAL_STRING("unknown-op", perform(t, Op::SoundStop, "lamp1", nullptr));
  TEST_ASSERT_EQUAL_STRING("bad-field", perform(t, Op::Act, "box1", "mix"));  // no parameters
  check("", t.host.take());

  TEST_ASSERT_EQUAL_STRING("", perform(t, Op::StopAll, nullptr, nullptr));
  check("1:motor1:0 ", t.host.take());

  t.host.ok = false;
  TEST_ASSERT_EQUAL_STRING("failed", perform(t, Op::MotorStop, "motor1", nullptr));
  TEST_ASSERT_EQUAL(0, t.engine.runState().failedCount());
}

void test_perform_custom_action() {
  Setup t;
  std::vector<Argument> received;
  t.host.onAction = [&](const Action& action) {
    received.assign(action.args, action.args + action.argCount);
  };
  // In any order; the host gets the order of the manifest.
  const Argument args[] = {{"speed", nullptr, 25}, {"time", "medium", 0}, {"color", "red", 0}};
  Action action{};
  action.op = Op::Act;
  action.name = "mix";
  action.args = args;
  action.argCount = 3;
  TEST_ASSERT_EQUAL_STRING("", errorName(t.engine.perform(action)));
  TEST_ASSERT_EQUAL(3, received.size());
  TEST_ASSERT_EQUAL_STRING("color", received[0].name);
  TEST_ASSERT_EQUAL_STRING("red", received[0].text);
  TEST_ASSERT_EQUAL_STRING("time", received[1].name);
  TEST_ASSERT_NULL(received[1].text);
  TEST_ASSERT_EQUAL_FLOAT(3, received[1].number);
  TEST_ASSERT_EQUAL_FLOAT(25, received[2].number);
}

// ------------------------------------------------------- calls from inside the callbacks

void test_host_stops_in_the_middle_of_a_rule() {
  Setup t(rule("\"start\"", std::string(kOn) + "," + kOff) + "," + rule("\"start\"", kOff));
  t.host.onAction = [&](const Action& action) {
    if (action.op == Op::LightSet) t.engine.stop();
  };
  t.engine.start();
  t.engine.tick(0);
  check("2:lamp1:100 1:motor1:0 ", t.host.take());
  TEST_ASSERT_FALSE(t.engine.runState().running());
}

void test_host_stops_while_being_stopped() {
  Setup t(rule("\"start\"", kWait));
  t.host.onAction = [&](const Action&) { t.engine.stop(); };
  t.engine.start();
  t.engine.tick(0);
  t.engine.stop();
  check("1:motor1:0 ", t.host.take());
}

void test_host_restarts_in_the_middle_of_a_rule() {
  Setup t(rule("\"start\"", std::string(kOn) + "," + kOff));
  bool once = true;
  t.host.onAction = [&](const Action& action) {
    if (action.op == Op::LightSet && once) {
      once = false;
      t.engine.start();
    }
  };
  t.engine.start();
  t.engine.tick(0);
  check("2:lamp1:100 1:motor1:0 ", t.host.take());
  t.engine.tick(10);
  check("2:lamp1:100 2:lamp1:0 ", t.host.take());
  TEST_ASSERT_FALSE(t.engine.runState().running());
}

void test_host_cannot_load_or_tick_inside_a_callback() {
  Setup t(rule("\"start\"", std::string(kOn) + "," + kOff));
  t.host.onAction = [&](const Action&) {
    TEST_ASSERT_EQUAL_STRING("busy", errorName(t.engine.load("{}", 2).code));
    TEST_ASSERT_EQUAL_STRING("busy", errorName(t.engine.setManifest("{}", 2).code));
    t.engine.tick(5000);
  };
  t.host.onState = [&](const RunState&) {
    TEST_ASSERT_EQUAL_STRING("busy", errorName(t.engine.load("{}", 2).code));
    t.engine.tick(5000);
  };
  t.engine.start();
  t.engine.tick(0);
  check("2:lamp1:100 2:lamp1:0 ", t.host.take());
}

// An event that an action causes at once waits for the next tick, so it cannot loop forever.
void test_events_from_the_host_wait_for_the_next_tick() {
  Setup t(rule(R"("event","name":"bump")", kOn));
  t.host.onAction = [&](const Action&) { t.engine.notify(Event::custom("box1", "bump")); };
  t.engine.start();
  t.engine.notify(Event::custom("box1", "bump"));
  t.engine.tick(0);
  check("2:lamp1:100 ", t.host.take());
  t.engine.tick(10);
  check("2:lamp1:100 ", t.host.take());
}

void test_events_during_a_start_rule_wait_for_the_next_tick() {
  Setup t(rule("\"start\"", kOn) + "," + rule(R"("event","name":"bump")", kOff));
  t.host.onAction = [&](const Action& action) {
    if (action.value == 100) t.engine.notify(Event::custom("box1", "bump"));
  };
  t.engine.start();
  t.engine.tick(0);
  check("2:lamp1:100 ", t.host.take());
  t.engine.tick(10);
  check("2:lamp1:0 ", t.host.take());
}

// The action succeeds, but the stop that the host asked for meanwhile does not.
void test_failed_stop_during_a_successful_action_stays_visible() {
  Setup t(rule("\"start\"", R"({"op":"motor.run","speed":"fast"})"));
  t.host.onAction = [&](const Action& action) {
    if (action.op != Op::MotorRun) return;
    t.host.ok = false;
    t.engine.stop();
    t.host.ok = true;
  };
  t.engine.start();
  t.engine.tick(0);
  TEST_ASSERT_FALSE(t.engine.runState().running());
  TEST_ASSERT_EQUAL(1, t.engine.runState().failedCount());
  TEST_ASSERT_FALSE(t.engine.runState().failed(0).hasRule);

  t.engine.stop();
  TEST_ASSERT_EQUAL(0, t.engine.runState().failedCount());
  TEST_ASSERT_EQUAL_STRING("", perform(t, Op::MotorRun, "motor1", "fast"));
  TEST_ASSERT_EQUAL(1, t.engine.runState().failedCount());
}

void test_start_while_being_replaced_is_dropped() {
  Setup t(rule("\"start\"", kWait));
  t.host.onAction = [&](const Action& action) {
    if (action.op == Op::MotorStop) t.engine.start();
  };
  bool shown = false;
  t.host.onState = [&](const RunState& state) { shown = state.running(); };
  t.engine.start();
  TEST_ASSERT_EQUAL_STRING("", t.load(rule("\"start\"", kOn)));
  TEST_ASSERT_FALSE(t.engine.runState().running());
  TEST_ASSERT_FALSE(shown);

  t.engine.start();
  TEST_ASSERT_TRUE(t.engine.setManifest(kManifest, strlen(kManifest)).ok());
  TEST_ASSERT_FALSE(t.engine.runState().running());
  TEST_ASSERT_FALSE(shown);
  t.host.take();
  t.engine.tick(0);
  check("", t.host.take());
}

void test_change_from_the_run_state_callback_is_told_later() {
  Setup t(rule("\"start\"", kWait));
  t.host.onState = [&](const RunState& state) {
    if (state.ruleCount() > 0) t.engine.stop();
  };
  t.engine.start();
  t.engine.tick(0);
  const int before = t.host.states;
  t.engine.tick(10);
  TEST_ASSERT_EQUAL(before + 1, t.host.states);
  TEST_ASSERT_FALSE(t.engine.runState().running());
  t.engine.tick(20);
  TEST_ASSERT_EQUAL(before + 1, t.host.states);
}

// ----------------------------------------------------------------------------- run state

void test_failure_survives_until_start() {
  Setup t(rule("\"start\"",
               std::string(R"({"op":"repeat","count":1,"do":[)") + kWait + "," + kOn + "]}"));
  t.host.ok = false;
  t.engine.start();
  t.engine.tick(0);
  t.engine.tick(1000);
  TEST_ASSERT_FALSE(t.engine.runState().running());
  TEST_ASSERT_EQUAL(1, t.engine.runState().failedCount());
  const FailedAction failed = t.engine.runState().failed(0);
  TEST_ASSERT_EQUAL_STRING("lamp1", failed.dev);
  TEST_ASSERT_TRUE(failed.hasRule);
  TEST_ASSERT_EQUAL(2, failed.path.length);
  TEST_ASSERT_EQUAL(0, failed.path.index[0]);
  TEST_ASSERT_EQUAL(1, failed.path.index[1]);
  t.engine.start();
  TEST_ASSERT_EQUAL(0, t.engine.runState().failedCount());
}

}  // namespace

void setUp() {}
void tearDown() {}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_wait_across_the_overflow_of_the_clock);
  RUN_TEST(test_late_tick_counts_from_itself);
  RUN_TEST(test_endless_repeats_do_not_block);
  RUN_TEST(test_hold_across_the_overflow_of_the_clock);
  RUN_TEST(test_nothing_runs_without_tick_or_program);
  RUN_TEST(test_rejected_documents_change_nothing);
  RUN_TEST(test_loading_stops_the_running_program);
  RUN_TEST(test_no_allocation_after_load);
  RUN_TEST(test_wait_until_far_before_the_first_reading);
  RUN_TEST(test_state_belongs_to_the_event);
  RUN_TEST(test_colour_outside_the_manifest_counts_as_none);
  RUN_TEST(test_unknown_events_are_ignored);
  RUN_TEST(test_too_many_events_keep_the_sensor_state);
  RUN_TEST(test_perform_resolves_and_checks);
  RUN_TEST(test_perform_custom_action);
  RUN_TEST(test_host_stops_in_the_middle_of_a_rule);
  RUN_TEST(test_host_stops_while_being_stopped);
  RUN_TEST(test_host_restarts_in_the_middle_of_a_rule);
  RUN_TEST(test_host_cannot_load_or_tick_inside_a_callback);
  RUN_TEST(test_events_from_the_host_wait_for_the_next_tick);
  RUN_TEST(test_events_during_a_start_rule_wait_for_the_next_tick);
  RUN_TEST(test_failed_stop_during_a_successful_action_stays_visible);
  RUN_TEST(test_start_while_being_replaced_is_dropped);
  RUN_TEST(test_change_from_the_run_state_callback_is_told_later);
  RUN_TEST(test_failure_survives_until_start);
  return UNITY_END();
}
