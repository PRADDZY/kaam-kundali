import Link from "next/link";
import { Header } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <Header locale="en" />
      <main id="main-content" className="container finder-page">
        <h1>Page unavailable</h1>
        <p>
          The portfolio may have been withdrawn or the link may have changed.
        </p>
        <Link href="/examples" className="button primary">
          Find examples
        </Link>
      </main>
    </>
  );
}
