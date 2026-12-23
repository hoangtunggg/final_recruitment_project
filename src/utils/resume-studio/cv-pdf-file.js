// Makes the PDF file in the browser. pdfmake and its font (Roboto, with Vietnamese) are large, so they load on first use only.
import { cvPdfDefinition } from "./cv-pdf-definition";

const TIMEOUT_MS = 30000; // pdfmake reports some failures to nobody: never wait forever

export async function createCvPdf(resume, t, name) {
  const [pdfMake, fonts] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  const lib = pdfMake.default ?? pdfMake;
  const vfs = fonts.default ?? fonts;
  let timer;
  const blob = await new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error("PDF not finished")), TIMEOUT_MS);
    try {
      lib.createPdf(cvPdfDefinition(resume, t), undefined, undefined, vfs.pdfMake?.vfs ?? vfs).getBlob(resolve);
    } catch (error) {
      reject(error);
    }
  }).finally(() => clearTimeout(timer));
  return new File([blob], name, { type: "application/pdf" });
}
