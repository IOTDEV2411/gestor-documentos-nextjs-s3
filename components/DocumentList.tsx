"use client";

import type { DocumentDTO } from "@/lib/types";
import { DocumentCard } from "./DocumentCard";

interface Props {
  documents: DocumentDTO[];
  onChanged: (doc: DocumentDTO) => void;
  onDeleted: (doc: DocumentDTO) => void;
  onTagClick: (tag: string) => void;
  onMetadataClick: (key: string, value: string) => void;
}

export function DocumentList({ documents, ...handlers }: Props) {
  return (
    <ul className="space-y-3" aria-label="Documentos">
      {documents.map((doc) => (
        <DocumentCard key={doc.id} document={doc} {...handlers} />
      ))}
    </ul>
  );
}
