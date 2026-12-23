// When a key counts as pressed. Tests the app's real CuePress.h. Run by quest/test/run.sh.
#include "CuePress.h"
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>

using namespace crow;

static int checks = 0;
static void Check(const char* aWhat, const bool aOk) {
  checks++;
  printf("%s  %s\n", aOk ? "ok" : "FAILED", aWhat);
  if (!aOk) exit(1);
}

struct Finger {
  CuePoke poke;
  double now = 100.0;
  int presses = 0, releases = 0;
  void At(const float aDistance, const bool aKeys = true, const bool aPinch = false) {
    const bool was = poke.down;
    now += 1.0 / 72.0;
    poke.Update(aKeys, aDistance, aPinch, now);
    presses += !was && poke.down;
    releases += was && !poke.down;
  }
  void Move(const float aFrom, const float aTo, const int aFrames, const float aJitter = 0.0f) {
    static std::mt19937 random(8);
    std::normal_distribution<float> noise(0.0f, 1.0f);
    for (int i = 1; i <= aFrames; ++i)
      At(aFrom + (aTo - aFrom) * i / aFrames + aJitter * noise(random));
  }
};

static CueRay Ray(const float aDegrees) {
  CueRay r;
  const float a = aDegrees * float(M_PI) / 180.0f;
  r.direction = { std::sin(a), 0.0f, -std::cos(a) };
  return r;
}
static float Degrees(const CueRay& r) { return std::atan2(r.direction[0], -r.direction[2]) * 180.0f / float(M_PI); }

int main() {
  { Finger f; f.Move(0.06f, -0.005f, 8); f.Move(-0.005f, 0.05f, 8);
    Check("a tap is one press and one release", f.presses == 1 && f.releases == 1); }
  { Finger f; for (int i = 0; i < 20; ++i) { f.Move(0.04f, -0.004f, 5, 0.0015f); f.Move(-0.004f, 0.04f, 5, 0.0015f); }
    Check("20 quick taps with 1.5 mm of jitter are 20 letters", f.presses == 20 && f.releases == 20); }
  { Finger f; f.Move(0.05f, 0.003f, 8); for (int i = 0; i < 720; ++i) f.Move(0.003f, 0.003f, 1, 0.002f);
    Check("a finger trembling on the surface for 10 seconds is one letter", f.presses == 1 && f.releases == 0); }
  { Finger f; f.Move(-0.08f, 0.01f, 20); f.Move(0.01f, 0.0f, 5);
    Check("a hand coming up from behind presses nothing", f.presses == 0); }
  { Finger f; for (int i = 0; i < 100; ++i) f.At(0.002f);
    Check("a hand already resting there when the keyboard opens presses nothing", f.presses == 0);
    Check("  and the ray still works", !f.poke.owns); }
  { Finger f; f.Move(0.07f, 0.045f, 10);
    Check("a hand near the keys leaves the ray working", f.poke.near && !f.poke.owns);
    f.Move(0.045f, 0.03f, 5); Check("a finger at the keys is the pointer", f.poke.owns); }
  { Finger f; f.Move(0.07f, 0.03f, 10); for (int i = 0; i < 10; ++i) f.At(0.0f, true, true);
    Check("a pinch that is being held is not turned into a finger press", f.presses == 0 && !f.poke.owns);
    f.At(0.0f); Check("  nor when it ends", f.presses == 0); }
  { Finger f; f.Move(0.06f, -0.005f, 8); f.At(-0.005f, false);
    Check("leaving the keyboard sideways lets go", f.releases == 1 && !f.poke.near); }
  { Finger f; f.Move(0.06f, -0.05f, 10); Check("pushing 5 cm through is still one press", f.presses == 1 && f.releases == 0);
    f.Move(-0.05f, 0.05f, 10); Check("  released on the way out", f.presses == 1 && f.releases == 1); }
  { Finger f; f.Move(0.06f, 0.0f, 8); f.Move(0.0f, 0.019f, 3); f.Move(0.019f, 0.0f, 3);
    Check("bouncing 2 cm off the key does not double it", f.presses == 1); }

  // Pinches: the hand turns while the fingers close.
  { CueSteadyAim a; double t = 10; for (int i = 0; i < 30; ++i) a.Remember(Ray(5.0f), t += 1.0 / 72);
    for (int i = 1; i <= 6; ++i) a.Remember(Ray(5.0f + 0.25f * i), t += 1.0 / 72);
    const float at = Degrees(a.Press(Ray(6.7f), t += 1.0 / 72));
    Check("a pinch types the key pointed at before the hand moved", std::fabs(at - 5.0f) < 0.1f);
    Check("  a wobble keeps it there", std::fabs(Degrees(a.Hold(Ray(6.0f))) - 5.0f) < 0.1f && a.locked);
    Check("  and so does letting go", std::fabs(Degrees(a.Hold(Ray(5.5f))) - 5.0f) < 0.1f);
    Check("  a real drag follows the hand", std::fabs(Degrees(a.Hold(Ray(13.0f))) - 13.0f) < 0.1f && !a.locked);
    Check("  and stays with it", std::fabs(Degrees(a.Hold(Ray(7.6f))) - 7.6f) < 0.1f); }
  { CueSteadyAim a; double t = 10; for (int i = 0; i < 30; ++i) a.Remember(Ray(float(i)), t += 1.0 / 72);
    Check("sweeping across the keys: the press goes where the ray is now",
          std::fabs(Degrees(a.Press(Ray(30.0f), t += 1.0 / 72)) - 30.0f) < 0.1f); }
  // Keys are nearly 3 degrees apart. A quick hop to the next one must not type the one before.
  { CueSteadyAim a; double t = 10; for (int i = 0; i < 30; ++i) a.Remember(Ray(0.0f), t += 1.0 / 72);
    Check("a hop to the next key and an instant pinch types the next key",
          std::fabs(Degrees(a.Press(Ray(2.7f), t += 1.0 / 72)) - 2.7f) < 0.1f); }
  { bool good = true;
    for (float apart : {1.0f, 1.5f, 1.9f}) for (int late = 0; late < 12; ++late) for (float fps : {25.0f, 72.0f, 120.0f}) {
      CueSteadyAim a; double t = 10; for (int i = 0; i < 40; ++i) a.Remember(Ray(0.0f), t += 1.0 / fps);
      for (int i = 0; i < late; ++i) a.Remember(Ray(apart), t += 1.0 / fps);
      good = good && std::fabs(Degrees(a.Press(Ray(apart), t += 1.0 / fps)) - apart) < 0.1f;
    }
    Check("a pointer that jumps to a key close by, at any frame rate: that key", good); }
  { for (int late = 0; late < 12; ++late) {
      CueSteadyAim a; double t = 10; for (int i = 0; i < 30; ++i) a.Remember(Ray(0.0f), t += 1.0 / 72);
      for (int i = 1; i <= 9; ++i) a.Remember(Ray(0.3f * i), t += 1.0 / 72);
      for (int i = 0; i < late; ++i) a.Remember(Ray(2.7f), t += 1.0 / 72);
      if (Degrees(a.Press(Ray(2.7f), t += 1.0 / 72)) < 1.4f) Check("a hop, then a pinch", false);
    }
    Check("a hop in an eighth of a second, then a pinch at any moment after it: the next key", true); }
  { CueSteadyAim a; Check("nothing remembered yet: the ray as it is", std::fabs(Degrees(a.Press(Ray(3.0f), 1.0)) - 3.0f) < 0.1f); }
  { CueSteadyAim a; double t = 10; for (int i = 0; i < 5; ++i) a.Remember(Ray(1.0f), t += 1.0 / 72);
    Check("an old ray is not used", std::fabs(Degrees(a.Press(Ray(3.0f), t + 1.0)) - 3.0f) < 0.1f); }
  { CueSteadyAim a; double t = 10; for (int i = 0; i < 500; ++i) a.Remember(Ray(2.0f), t += 1.0 / 120);
    for (int i = 1; i <= 10; ++i) a.Remember(Ray(2.0f + 0.15f * i), t += 1.0 / 120);
    Check("the same at 120 frames a second", std::fabs(Degrees(a.Press(Ray(3.5f), t += 1.0 / 120)) - 2.0f) < 0.1f); }
  printf("%d press checks passed\n", checks);
}
