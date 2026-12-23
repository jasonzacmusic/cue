// The renderer's "tell me when this window has been drawn", in every order Java can answer.
//
//   cue_callbacks_test            the app's own CueCallbacks.h
//   cue_callbacks_test address    the way it was until 0.8.0: Java held an address, and one second answer closed Cue.
//                                 Built with the address checker this has to fail. run.sh sees to it that it does.
#include "CueCallbacks.h"

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <thread>
#include <vector>

using crow::CueCallbacks;

static int sPassed = 0;
static void check(const bool aOk, const std::string& aName) {
  if (!aOk) { printf("FAILED: %s\n", aName.c_str()); exit(1); }
  sPassed++;
}

static int address() {
  auto held = std::make_shared<std::string>("a window's surface, long enough to be kept on the heap");
  size_t seen = 0;
  auto number = (int64_t) (uintptr_t) new std::function<void()>([held, &seen] { seen += held->size(); });
  auto run = [&] { auto function = (std::function<void()>*) (uintptr_t) number; (*function)(); delete function; };
  run(); // The New Tab page is drawn.
  run(); // The website that takes its place is drawn, and answers with the same address.
  printf("%zu\n", seen);
  return 0;
}

int main(int argc, char** argv) {
  if (argc > 1 && !strcmp(argv[1], "address")) return address();

  // Every order of: drawn, drawn again (New Tab page, then a website), the finaliser, the renderer going away,
  // and another window's surface being made in between.
  std::vector<std::string> events = {"drawn", "drawn again", "finaliser", "shutdown", "another surface"};
  std::sort(events.begin(), events.end());
  do {
    CueCallbacks all;
    auto held = std::make_shared<int>(0);
    int ran = 0;
    const int64_t number = all.Keep([held, &ran] { ran++; });
    std::string order;
    bool here = true;
    int expected = 0, others = 0;
    for (const auto& event : events) {
      order += (order.empty() ? "" : ", ") + event;
      if (event == "another surface") {
        const int64_t other = all.Keep([&others] { others++; });
        check(other != number, order + ": a number is not given twice");
      } else if (event == "shutdown") { all.Clear(); here = false; }
      else if (event == "finaliser") { check(all.Drop(number) == here, order); here = false; }
      else { check(all.Run(number) == here, order); expected += here; here = false; }
      check(ran == expected && ran <= 1, order + ": runs once at most");
      check((held.use_count() == 2) == here, order + ": let go as soon as it is used, and not before");
      check(others == 0, order + ": never somebody else's");
    }
    all.Clear();
    check(all.Count() == 0 && held.use_count() == 1, order + ": nothing is left behind");
  } while (std::next_permutation(events.begin(), events.end()));

  CueCallbacks all;
  check(all.Keep(nullptr) == 0 && !all.Run(0) && !all.Drop(0) && !all.Run(77) && !all.Drop(-5), "nothing to call, and numbers never given");

  // One that asks for the next, runs itself again and drops itself while it runs.
  int64_t self = 0, next = 0;
  int times = 0;
  self = all.Keep([&] { times++; next = all.Keep([&] { times += 10; }); check(!all.Run(self) && !all.Drop(self), "not twice from inside"); });
  check(all.Run(self) && times == 1 && all.Run(next) && times == 11 && all.Count() == 0, "from inside another");

  // One whose end keeps the lock's owner busy: it asks for more while it is being destroyed.
  struct Last { CueCallbacks* all; ~Last() { all->Keep([] {}); } };
  { auto last = std::make_shared<Last>(Last{&all}); all.Clear(); all.Keep([last] {}); }
  all.Clear();
  check(true, "destroyed outside the lock");
  all.Clear();

  // The render thread and Java's finaliser thread at the same moment.
  for (int round = 0; round < 2000; round++) {
    std::atomic<int> ran{0}, won{0};
    const int64_t number = all.Keep([&ran] { ran++; });
    std::thread one([&] { won += all.Run(number); }), two([&] { won += all.Drop(number); }), three([&] { won += all.Run(number); });
    one.join(); two.join(); three.join();
    check(won == 1 && ran <= 1, "one of three threads");
  }
  check(all.Count() == 0, "nothing left after the threads");
  printf("%d drawing callback checks passed\n", sPassed);
}
