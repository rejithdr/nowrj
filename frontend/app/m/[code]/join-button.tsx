"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { isSignedIn, primaryButton, signInAndReturn } from "../../lib/ui";

/** "Join NowRJ" for visitors; signed-in listeners go straight to what's on. */
export default function JoinButton() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void isSignedIn()
      .then((yes) => alive && setSignedIn(yes))
      .catch(() => alive && setSignedIn(false));
    return () => {
      alive = false;
    };
  }, []);
  if (signedIn) {
    return (
      <Link href="/" className={`${primaryButton} mt-3`}>
        See what&apos;s on now
      </Link>
    );
  }
  return (
    <button type="button" onClick={signInAndReturn} className={`${primaryButton} mt-3`}>
      Join NowRJ with Google
    </button>
  );
}
