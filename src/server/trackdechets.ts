export interface TrackdechetsSyncResult {
  configured: boolean;
  synced: boolean;
  bsdReference: string;
  remoteStatus?: string;
  recipientName?: string;
  recipientSiret?: string;
  wasteCode?: string;
  quantityTonnes?: number;
  message: string;
}

export async function syncBsdWithTrackdechets(
  bsdReference: string
): Promise<TrackdechetsSyncResult> {
  const token = process.env.TRACKDECHETS_API_TOKEN?.trim();
  const apiUrl =
    process.env.TRACKDECHETS_API_URL?.trim() ||
    'https://api.trackdechets.beta.gouv.fr/graphql';

  if (!token) {
    return {
      configured: false,
      synced: false,
      bsdReference,
      message:
        'Trackdéchets API credentials (TRACKDECHETS_API_TOKEN) are not configured. Configure the secret to enable live Trackdéchets synchronization.',
    };
  }

  const query = `
    query GetBsdd($readableId: String!) {
      bsdd(readableId: $readableId) {
        id
        readableId
        status
        wasteDetails {
          code
          name
          quantity
        }
        recipient {
          company {
            name
            siret
          }
        }
      }
    }
  `;

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query,
        variables: { readableId: bsdReference },
      }),
    });

    if (!response.ok) {
      return {
        configured: true,
        synced: false,
        bsdReference,
        message: `Trackdéchets API returned HTTP ${response.status}. Verify token permissions or BSD reference.`,
      };
    }

    const payload = (await response.json()) as {
      data?: {
        bsdd?: {
          readableId: string;
          status: string;
          wasteDetails?: { code?: string; name?: string; quantity?: number };
          recipient?: { company?: { name?: string; siret?: string } };
        };
      };
      errors?: Array<{ message: string }>;
    };

    if (payload.errors && payload.errors.length > 0) {
      return {
        configured: true,
        synced: false,
        bsdReference,
        message: `Trackdéchets error: ${payload.errors[0].message}`,
      };
    }

    const bsdd = payload.data?.bsdd;
    if (!bsdd) {
      return {
        configured: true,
        synced: false,
        bsdReference,
        message: `BSD "${bsdReference}" was not found in Trackdéchets.`,
      };
    }

    const statusMap: Record<string, string> = {
      DRAFT: 'Draft',
      SEALED: 'Sealed',
      SENT: 'Sent',
      RECEIVED: 'Received',
      PROCESSED: 'Processed',
      AWAITING_GROUP: 'Sent',
    };

    return {
      configured: true,
      synced: true,
      bsdReference: bsdd.readableId || bsdReference,
      remoteStatus: statusMap[bsdd.status] || bsdd.status,
      recipientName: bsdd.recipient?.company?.name,
      recipientSiret: bsdd.recipient?.company?.siret,
      wasteCode: bsdd.wasteDetails?.code,
      quantityTonnes: bsdd.wasteDetails?.quantity,
      message: `Synchronized live status (${statusMap[bsdd.status] || bsdd.status}) from Trackdéchets.`,
    };
  } catch (err) {
    return {
      configured: true,
      synced: false,
      bsdReference,
      message: `Failed to reach Trackdéchets API: ${err instanceof Error ? err.message : 'Network error'}`,
    };
  }
}
