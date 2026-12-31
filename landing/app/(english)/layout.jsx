import SiteLayout from "../SiteLayout";
import { metadataFor } from "../site";
export const metadata = metadataFor("en");
export default function Layout({ children }) {
  return <SiteLayout lang="en">{children}</SiteLayout>;
}
