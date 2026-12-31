"use client";

import { dark } from "@clerk/themes";
import { useTheme } from "next-themes";
import { SignUp } from "@clerk/nextjs";

const SignUpPage = () => {
  const { resolvedTheme } = useTheme();

  return (
    <SignUp
      // Google and GitHub open in a small window, so this page stays put instead of going blank
      // while the browser visits them and comes back
      oauthFlow="popup"
      appearance={{
        theme: resolvedTheme === "dark" ? dark : undefined,
        elements: {
          cardBox: "border border-border shadow-xl dark:shadow-xl-dark",
          card: "bg-surface shadow-sm dark:shadow-md-dark",
          footer: "bg-surface-secondary",
          socialButtonsBlockButton: "hover:shadow-md dark:hover:shadow-sm-dark duration-300",
        },
      }}
    />
  );
};

export default SignUpPage;
