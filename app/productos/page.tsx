import { ProductCatalog } from "@/components/product-catalog";
import { productsForOrganization } from "@/lib/data";

export const metadata = { title: "Productos" };

export default async function ProductsPage() {
  return <div className="content"><ProductCatalog products={await productsForOrganization()} /></div>;
}
